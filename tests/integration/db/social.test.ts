/**
 * Le réseau social dans la base : qui peut écrire quoi, compteurs tenus par déclencheurs,
 * notifications créées une seule fois, signalements et modération.
 */
import { randomUUID } from "node:crypto";

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import {
  anonClient,
  cleanup,
  closePool,
  createActor,
  insertPlantation,
  moderate,
  service,
  sql,
  type Actor,
} from "./helpers/db";

let planter: Actor;
let awa: Actor;
let ousmane: Actor;
let moderator: Actor;
let tree: string;

beforeAll(async () => {
  [planter, awa, ousmane, moderator] = await Promise.all([
    createActor(),
    createActor(),
    createActor(),
    createActor(["moderator"]),
  ]);
});

afterEach(async () => {
  const ids = [planter.id, awa.id, ousmane.id, moderator.id];
  await sql("delete from public.plantations where user_id = any($1::uuid[])", [ids]);
  await sql("delete from public.comments where user_id = any($1::uuid[])", [ids]);
  await sql("delete from public.reports where reporter_id = any($1::uuid[])", [ids]);
  await sql("delete from public.notifications where user_id = any($1::uuid[])", [ids]);
  await sql("update public.profiles set status = 'active' where id = any($1::uuid[])", [ids]);
});

afterAll(async () => {
  await cleanup();
  await closePool();
});

const approvedTree = async (owner: Actor = planter) => insertPlantation(owner.id, { status: "approved", photo: true });

async function comment(by: Actor, on: string, content = `Bravo ${randomUUID()}`) {
  return service.rpc("add_comment", { p_actor_id: by.id, p_plantation_id: on, p_content: content });
}

const react = (by: Actor, on: string, type: "encouragement" | "bravo" | "seedling" | "heart" = "bravo") =>
  service.rpc("toggle_reaction", { p_actor_id: by.id, p_plantation_id: on, p_type: type });

const report = (by: Actor, type: "plantation" | "comment" | "profile" | "product" | "message", id: string) =>
  service.rpc("file_report", { p_actor_id: by.id, p_target_type: type, p_target_id: id, p_reason: "insult" });

const resolve = (type: "plantation" | "comment" | "profile", id: string, action: string, by: Actor = moderator) =>
  service.rpc("resolve_reports", { p_actor_id: by.id, p_target_type: type, p_target_id: id, p_action: action });

async function counts(id: string) {
  const { data, error } = await anonClient().rpc("social_counts", { p_ids: [id] });
  expect(error).toBeNull();
  return data?.[0];
}

const notifications = (of: Actor) =>
  sql<{ type: string; payload: Record<string, unknown> }>(
    "select type, payload from public.notifications where user_id = $1 order by created_at, type",
    [of.id],
  );

const statusOf = async (id: string) =>
  (await sql<{ status: string }>("select status from public.comments where id = $1", [id]))[0]?.status;

describe("aucune écriture depuis le navigateur", () => {
  it("refuse de commenter, même en son nom, sans passer par le serveur", async () => {
    tree = await approvedTree();
    const { error } = await awa.client
      .from("comments")
      .insert({ plantation_id: tree, user_id: awa.id, content: "Direct" });
    expect(error?.code).toBe("42501");
  });

  it("refuse de réagir au nom d'un autre", async () => {
    tree = await approvedTree();
    const { error } = await awa.client
      .from("reactions")
      .insert({ plantation_id: tree, user_id: ousmane.id, type: "bravo" });
    expect(error?.code).toBe("42501");
    expect(await counts(tree)).toMatchObject({ bravo: 0 });
  });

  it("refuse de modifier ou de supprimer le commentaire d'un autre", async () => {
    tree = await approvedTree();
    const { data: id } = await comment(awa, tree, "Le mien");

    await ousmane.client.from("comments").update({ content: "changé" }).eq("id", id!);
    await ousmane.client.from("comments").delete().eq("id", id!);

    expect(await sql("select content, status from public.comments where id = $1", [id])).toEqual([
      { content: "Le mien", status: "visible" },
    ]);
  });

  it.each(["add_comment", "delete_comment", "toggle_reaction", "file_report", "resolve_reports", "report_queue"] as const)(
    "la fonction %s n'est appelable ni par un visiteur ni par une personne connectée",
    async (name) => {
      const rows = await sql<{ anon: boolean; authenticated: boolean }>(
        `select has_function_privilege('anon', oid, 'EXECUTE') as anon,
                has_function_privilege('authenticated', oid, 'EXECUTE') as authenticated
           from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace`,
        [name],
      );
      expect(rows).toEqual([{ anon: false, authenticated: false }]);
    },
  );
});

describe("commentaires", () => {
  it("sont refusés sur un arbre qui n'est pas publié", async () => {
    tree = await insertPlantation(planter.id, { status: "pending" });
    const { error } = await comment(awa, tree);
    expect(error?.code).toBe("PL404");
  });

  it("sont refusés à un compte suspendu", async () => {
    tree = await approvedTree();
    await sql("update public.profiles set status = 'suspended' where id = $1", [awa.id]);
    const { error } = await comment(awa, tree);
    expect(error?.code).toBe("42501");
  });

  it("refusent le même texte envoyé deux fois, accents et majuscules à part", async () => {
    tree = await approvedTree();
    expect((await comment(awa, tree, "Très bel arbre")).error).toBeNull();
    expect((await comment(awa, tree, "tres bel ARBRE")).error?.code).toBe("PL409");
    // Une autre personne peut dire la même chose.
    expect((await comment(ousmane, tree, "Très bel arbre")).error).toBeNull();
  });

  it.each(["Espèce de connard", "ENCULÉ !", "c'est une pute."])("refusent un mot interdit : %s", async (content) => {
    tree = await approvedTree();
    expect((await comment(awa, tree, content)).error?.code).toBe("PL422");
  });

  it("ne refusent pas un mot qui en contient un autre", async () => {
    tree = await approvedTree();
    expect((await comment(awa, tree, "Une dispute sur le computer")).error).toBeNull();
  });

  it("refusent le texte vide et le texte de plus de 500 caractères", async () => {
    tree = await approvedTree();
    expect((await comment(awa, tree, "")).error?.code).toBe("23514");
    expect((await comment(awa, tree, "a".repeat(501))).error?.code).toBe("23514");
  });

  it("sont plafonnés à vingt par heure, même envoyés en même temps", async () => {
    tree = await approvedTree();
    const results = await Promise.all(Array.from({ length: 24 }, (_, index) => comment(awa, tree, `Message ${index}`)));
    expect(results.filter((result) => !result.error)).toHaveLength(20);
    expect(results.flatMap((result) => (result.error ? [result.error.code] : []))).toEqual(Array(4).fill("PL429"));
    expect(await counts(tree)).toMatchObject({ comments: 20 });
  });

  it("ne sont retirés que par leur auteur", async () => {
    tree = await approvedTree();
    const { data: id } = await comment(awa, tree);

    expect((await service.rpc("delete_comment", { p_actor_id: ousmane.id, p_comment_id: id! })).data).toBe(false);
    expect(await statusOf(id!)).toBe("visible");

    expect((await service.rpc("delete_comment", { p_actor_id: awa.id, p_comment_id: id! })).data).toBe(true);
    expect(await statusOf(id!)).toBe("deleted");
    expect(await counts(tree)).toMatchObject({ comments: 0 });
  });

  it("se lisent par pages, sans les retirés ni ceux d'un compte suspendu", async () => {
    tree = await approvedTree();
    for (let index = 0; index < 5; index++) await comment(awa, tree, `Numéro ${index}`);
    const { data: hidden } = await comment(awa, tree, "Retiré");
    await service.rpc("delete_comment", { p_actor_id: awa.id, p_comment_id: hidden! });
    await comment(ousmane, tree, "D'un compte bientôt suspendu");
    await sql("update public.profiles set status = 'suspended' where id = $1", [ousmane.id]);

    type Page = { items: { id: string; content: string; created_at: string; first_name: string }[]; more: boolean };
    const first = (await anonClient().rpc("plantation_comments", { p_plantation_id: tree, page_size: 3 })).data as Page;
    expect(first.items.map((item) => item.content)).toEqual(["Numéro 4", "Numéro 3", "Numéro 2"]);
    expect(first.more).toBe(true);
    expect(first.items[0]).toMatchObject({ first_name: "Awa" });

    const last = first.items.at(-1)!;
    const second = (
      await anonClient().rpc("plantation_comments", {
        p_plantation_id: tree,
        page_size: 3,
        before_at: last.created_at,
        before_id: last.id,
      })
    ).data as Page;
    expect(second.items.map((item) => item.content)).toEqual(["Numéro 1", "Numéro 0"]);
    expect(second.more).toBe(false);
    expect(await counts(tree)).toMatchObject({ comments: 5 });

    await sql("update public.profiles set status = 'active' where id = $1", [ousmane.id]);
    expect(await counts(tree)).toMatchObject({ comments: 6 });
  });

  it("ne se lisent plus quand l'arbre quitte la publication", async () => {
    tree = await approvedTree();
    await comment(awa, tree);
    await moderate(moderator, tree, "flagged");
    const { data } = await anonClient().rpc("plantation_comments", { p_plantation_id: tree });
    expect(data).toEqual({ items: [], more: false });
    expect(await counts(tree)).toBeUndefined();
  });
});

describe("réactions et compteurs", () => {
  it("se posent et se retirent, une par type et par personne", async () => {
    tree = await approvedTree();
    expect((await react(awa, tree, "bravo")).data).toBe(true);
    expect((await react(awa, tree, "seedling")).data).toBe(true);
    expect((await react(ousmane, tree, "bravo")).data).toBe(true);
    expect(await counts(tree)).toMatchObject({ bravo: 2, seedling: 1, heart: 0, encouragement: 0 });

    expect((await react(awa, tree, "bravo")).data).toBe(false);
    expect(await counts(tree)).toMatchObject({ bravo: 1, seedling: 1 });
  });

  it("restent justes après des bascules répétées, même simultanées", async () => {
    tree = await approvedTree();
    for (let round = 0; round < 3; round++) await react(awa, tree, "heart");
    await Promise.all(Array.from({ length: 6 }, () => react(ousmane, tree, "heart")));
    const [actual] = await sql<{ count: number }>(
      "select count(*)::int as count from public.reactions where plantation_id = $1 and type = 'heart'",
      [tree],
    );
    expect((await counts(tree))?.heart).toBe(actual!.count);
    expect(actual!.count).toBe(1);
  });

  it("sont refusées sur un arbre non publié et à un compte suspendu", async () => {
    tree = await insertPlantation(planter.id, { status: "rejected" });
    expect((await react(awa, tree)).error?.code).toBe("PL404");

    tree = await approvedTree();
    await sql("update public.profiles set status = 'suspended' where id = $1", [awa.id]);
    expect((await react(awa, tree)).error?.code).toBe("42501");
  });

  it("les compteurs suivent la suppression d'un compte", async () => {
    tree = await approvedTree();
    const leaving = await createActor();
    await comment(leaving, tree);
    await react(leaving, tree, "bravo");
    expect(await counts(tree)).toMatchObject({ comments: 1, bravo: 1 });

    await sql("delete from auth.users where id = $1", [leaving.id]);
    expect(await counts(tree)).toMatchObject({ comments: 0, bravo: 0 });
  });

  it("disparaissent avec l'arbre, sans erreur", async () => {
    tree = await approvedTree();
    await comment(awa, tree);
    await react(ousmane, tree);
    await sql("delete from public.plantations where id = $1", [tree]);
    expect(await sql("select 1 from public.plantation_social_counts where plantation_id = $1", [tree])).toEqual([]);
    expect(await sql("select 1 from public.comments where plantation_id = $1", [tree])).toEqual([]);
  });
});

describe("notifications", () => {
  it("préviennent le planteur une fois par commentaire et une fois par personne qui réagit", async () => {
    tree = await approvedTree();
    await comment(awa, tree);
    await react(awa, tree, "bravo");
    await react(awa, tree, "bravo");
    await react(awa, tree, "bravo");
    await react(awa, tree, "heart");

    expect(await notifications(planter)).toEqual([
      { type: "comment.received", payload: { plantation_id: tree } },
      { type: "reaction.received", payload: { plantation_id: tree } },
    ]);
  });

  it("ne préviennent personne de ses propres gestes", async () => {
    tree = await approvedTree();
    await comment(planter, tree);
    await react(planter, tree);
    expect(await notifications(planter)).toEqual([]);
  });
});

describe("signalements", () => {
  it("ne sont lisibles que par leur auteur et par la modération", async () => {
    tree = await approvedTree();
    expect((await report(awa, "plantation", tree)).error).toBeNull();

    const read = async (by: Actor) =>
      (await by.client.from("reports").select("id").eq("target_id", tree)).data?.length ?? 0;
    expect(await read(awa)).toBe(1);
    expect(await read(moderator)).toBe(1);
    expect(await read(ousmane)).toBe(0);
    expect(await read(planter)).toBe(0);
    expect((await anonClient().from("reports").select("id")).error).not.toBeNull();
  });

  it("ne s'ajoutent pas une seconde fois tant qu'ils sont ouverts", async () => {
    tree = await approvedTree();
    await report(awa, "plantation", tree);
    expect((await report(awa, "plantation", tree)).error).toBeNull();
    expect(await sql("select 1 from public.reports where target_id = $1", [tree])).toHaveLength(1);
  });

  it("refusent son propre contenu, un contenu caché et ce qui n'existe pas encore", async () => {
    tree = await approvedTree();
    const { data: own } = await comment(awa, tree);
    const { data: gone } = await comment(ousmane, tree);
    await service.rpc("delete_comment", { p_actor_id: ousmane.id, p_comment_id: gone! });
    const pending = await insertPlantation(planter.id, { status: "pending" });

    for (const [type, id] of [
      ["comment", own!],
      ["comment", gone!],
      ["plantation", pending],
      ["profile", awa.id],
      ["product", randomUUID()],
      ["message", randomUUID()],
    ] as const) {
      expect((await report(awa, type, id)).error?.code, type).toBe("PL404");
    }
  });

  it("sont traités par la modération seule, qui masque et avertit, et préviennent une seule fois", async () => {
    tree = await approvedTree();
    const { data: id } = await comment(ousmane, tree);
    await report(awa, "comment", id!);
    await report(planter, "comment", id!);

    expect((await resolve("comment", id!, "hidden", awa)).error?.code).toBe("42501");
    expect((await resolve("comment", id!, "hidden")).data).toBe(2);
    expect((await resolve("comment", id!, "hidden")).data).toBe(0);

    expect(await statusOf(id!)).toBe("hidden");
    expect(await counts(tree)).toMatchObject({ comments: 0 });
    expect((await notifications(ousmane)).map((row) => row.type)).toEqual(["moderation.warning"]);
    expect((await notifications(awa)).map((row) => row.type)).toEqual(["report.handled"]);
    expect((await notifications(planter)).map((row) => row.type)).toEqual(["comment.received", "report.handled"]);
  });

  it("se présentent à la modération une ligne par contenu, du plus ancien au plus récent", async () => {
    tree = await approvedTree();
    const { data: id } = await comment(ousmane, tree);
    await report(awa, "comment", id!);
    await report(planter, "comment", id!);
    await report(awa, "plantation", tree);

    const queue = async (args: object = {}) => {
      const { data, error } = await service.rpc("report_queue", args);
      expect(error).toBeNull();
      return data!.filter((row) => [id, tree].includes(row.target_id));
    };
    const rows = await queue();
    expect(rows.map((row) => [row.target_type, row.reports, row.reasons])).toEqual([
      ["comment", 2, ["insult"]],
      ["plantation", 1, ["insult"]],
    ]);
    const [first] = rows;
    expect((await queue({ p_after_at: first!.first_at, p_after_id: first!.target_id })).map((row) => row.target_id)).toEqual([
      tree,
    ]);

    await resolve("comment", id!, "dismissed");
    expect((await queue()).map((row) => row.target_id)).toEqual([tree]);
  });

  it("classent sans suite sans toucher au contenu ni avertir son auteur", async () => {
    tree = await approvedTree();
    const { data: id } = await comment(ousmane, tree);
    await report(awa, "comment", id!);

    expect((await resolve("comment", id!, "dismissed")).data).toBe(1);
    expect(await statusOf(id!)).toBe("visible");
    expect(await notifications(ousmane)).toEqual([]);
    expect(await sql("select status, resolution from public.reports where target_id = $1", [id])).toEqual([
      { status: "dismissed", resolution: "dismissed" },
    ]);
  });

  it("retirent un arbre de la publication quand il est masqué", async () => {
    tree = await approvedTree();
    await report(awa, "plantation", tree);
    expect((await resolve("plantation", tree, "hidden")).data).toBe(1);
    expect(await sql("select status from public.plantations where id = $1", [tree])).toEqual([{ status: "flagged" }]);
  });

  it("ne masquent pas un compte", async () => {
    await report(awa, "profile", ousmane.id);
    expect((await resolve("profile", ousmane.id, "hidden")).error?.code).toBe("22023");
    expect((await resolve("profile", ousmane.id, "warned")).data).toBe(1);
  });
});
