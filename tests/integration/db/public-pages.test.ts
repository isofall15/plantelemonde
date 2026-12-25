/**
 * Les tables du Prompt 15 et les deux lectures de l'accueil : qui peut quoi, et ce qui sort.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  anonClient,
  cleanup,
  closePool,
  createActor,
  createUser,
  daysFromToday,
  expectPermissionDenied,
  insertPlantation,
  moderate,
  service,
  sql,
  type Actor,
} from "./helpers/db";

const marker = `test-${randomUUID().slice(0, 8)}`;
const message = {
  full_name: "Awa Diatta",
  email: `${marker}@plantelemonde.test`,
  subject: "Bonjour",
  message: "Je voudrais planter avec vous.",
  ip_hash: "a".repeat(64),
};

let member: Actor;
let moderator: Actor;
let admin: Actor;

beforeAll(async () => {
  [member, moderator, admin] = await Promise.all([createActor(), createActor(["moderator"]), createActor(["admin"])]);
  await sql(
    `insert into public.partners (name, descriptions, category, active)
     values ($1, '{"fr":"Actif"}', 'ngo', true), ($2, '{"fr":"Caché"}', 'school', false)`,
    [`${marker} actif`, `${marker} caché`],
  );
  const { error } = await service.from("contact_messages").insert(message);
  if (error) throw error;
});

afterAll(async () => {
  await sql("delete from public.partners where name like $1", [`${marker}%`]);
  await sql("delete from public.contact_messages where email = $1", [message.email]);
  await cleanup();
  await closePool();
});

const mine = (rows: { name: string }[] | null) =>
  (rows ?? []).map((row) => row.name).filter((name) => name.startsWith(marker)).sort();

describe("partners", () => {
  const added = { name: `${marker} ajouté`, descriptions: { fr: "Ajouté" }, category: "organisation" } as const;

  it("un visiteur et un membre ne voient que les partenaires actifs", async () => {
    for (const client of [anonClient(), member.client, moderator.client]) {
      const { data, error } = await client.from("partners").select("name").limit(1000);
      expect(error).toBeNull();
      expect(mine(data)).toEqual([`${marker} actif`]);
    }
  });

  it("l'administration les voit tous", async () => {
    const { data } = await admin.client.from("partners").select("name").limit(1000);
    expect(mine(data)).toEqual([`${marker} actif`, `${marker} caché`]);
  });

  it("un visiteur n'ajoute rien", async () => {
    const { error } = await anonClient().from("partners").insert(added);
    expectPermissionDenied(error);
  });

  it("ni un membre ni la modération n'ajoutent, ne changent ou ne suppriment", async () => {
    for (const client of [member.client, moderator.client]) {
      expectPermissionDenied((await client.from("partners").insert(added)).error);
      const changed = await client.from("partners").update({ name: `${marker} pris` }).eq("name", `${marker} actif`).select();
      expectPermissionDenied(changed.error);
      const removed = await client.from("partners").delete().eq("name", `${marker} actif`).select();
      expectPermissionDenied(removed.error);
    }
    expect(await sql("select 1 from public.partners where name = $1", [`${marker} actif`])).toHaveLength(1);
  });

  // Depuis le Prompt 24, l'administration passe par le serveur, qui inscrit chaque geste au journal
  // (tests/integration/admin/behaviors.test.ts) : sa session de navigateur n'écrit plus.
  it("l'administration n'écrit pas non plus depuis son navigateur", async () => {
    expectPermissionDenied((await admin.client.from("partners").insert(added)).error);
    expectPermissionDenied((await admin.client.from("partners").update({ position: 3 }).eq("name", `${marker} actif`)).error);
    expectPermissionDenied((await admin.client.from("partners").delete().eq("name", `${marker} actif`)).error);
    expect(await sql("select 1 from public.partners where name = $1", [`${marker} actif`])).toHaveLength(1);
  });

  it("la base refuse un site qui n'est pas en http et une description sans français", async () => {
    await expect(
      sql("insert into public.partners (name, descriptions, category, website) values ($1, '{\"fr\":\"x\"}', 'ngo', 'javascript:alert(1)')", [
        `${marker} mauvais`,
      ]),
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      sql("insert into public.partners (name, descriptions, category) values ($1, '{\"en\":\"x\"}', 'ngo')", [`${marker} anglais`]),
    ).rejects.toMatchObject({ code: "23514" });
  });

  it("le bucket des logos est public en lecture, sans SVG, et fermé à l'écriture", async () => {
    const [bucket] = await sql<{ public: boolean; allowed_mime_types: string[] }>(
      "select public, allowed_mime_types from storage.buckets where id = 'partner-logos'",
    );
    expect(bucket).toEqual({ public: true, allowed_mime_types: ["image/png", "image/webp", "image/jpeg"] });
    for (const client of [anonClient(), member.client, admin.client]) {
      const { error } = await client.storage
        .from("partner-logos")
        .upload(`${marker}.png`, new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" }));
      expect(error).not.toBeNull();
    }
  });
});

describe("contact_messages", () => {
  it("ni un visiteur ni un membre ne les lisent", async () => {
    expectPermissionDenied((await anonClient().from("contact_messages").select("id").limit(1)).error);
    for (const client of [member.client, moderator.client]) {
      const { data, error } = await client.from("contact_messages").select("id").eq("email", message.email);
      expect(error).toBeNull();
      expect(data).toEqual([]);
    }
  });

  it("l'administration les lit, sans pouvoir les changer", async () => {
    const { data } = await admin.client.from("contact_messages").select("subject, status").eq("email", message.email);
    expect(data).toEqual([{ subject: "Bonjour", status: "new" }]);
    expectPermissionDenied(
      (await admin.client.from("contact_messages").update({ status: "read" }).eq("email", message.email)).error,
    );
  });

  it("personne d'autre que le serveur n'en écrit", async () => {
    for (const client of [anonClient(), member.client, admin.client]) {
      expectPermissionDenied((await client.from("contact_messages").insert(message)).error);
    }
  });
});

describe("accueil : les derniers arbres approuvés", () => {
  type Item = { id: string; planter_id: string | null } & Record<string, unknown>;
  const read = async (howMany?: number) => {
    const { data, error } = await anonClient().rpc("latest_plantations", howMany ? { how_many: howMany } : {});
    expect(error).toBeNull();
    return data as unknown as Item[];
  };

  /** Par la voie de la modération, la seule qui date l'approbation. */
  const approve = async (id: string) => {
    const { error } = await moderate(moderator, id, "approved");
    expect(error).toBeNull();
  };

  it("montre les arbres dans l'ordre de leur approbation, pas de leur plantation", async () => {
    const planter = await createUser({ first_name: "Fatou", last_name: "Sané" });
    // Planté il y a longtemps mais approuvé en dernier.
    const recent = await insertPlantation(planter.id, { photo: true, plantedOn: daysFromToday(-1) });
    const old = await insertPlantation(planter.id, { photo: true, plantedOn: daysFromToday(-60) });
    const withoutPhoto = await insertPlantation(planter.id);
    const pending = await insertPlantation(planter.id, { photo: true });
    for (const id of [recent, old, withoutPhoto]) await approve(id);

    const ids = (await read(12)).map((item) => item.id);

    expect(ids.indexOf(old)).toBe(0);
    expect(ids.indexOf(recent)).toBe(1);
    expect(ids).not.toContain(withoutPhoto);
    expect(ids).not.toContain(pending);
  });

  it("place un arbre approuvé sans date d'approbation après les arbres datés", async () => {
    const planter = await createUser({ first_name: "Mariama", last_name: "Sagna" });
    const dated = await insertPlantation(planter.id, { photo: true });
    await approve(dated);
    // Écrit directement en base, sans passer par la modération : aucune date.
    const undated = await insertPlantation(planter.id, { status: "approved", photo: true });

    const ids = (await read(12)).map((item) => item.id);

    expect(ids.indexOf(dated)).toBe(0);
    expect(ids.indexOf(undated)).not.toBe(0);
  });

  it("rend les mêmes colonnes et les mêmes valeurs que la galerie", async () => {
    const latest = await read(3);
    const { data } = await anonClient().rpc("gallery_page", { page_size: 24 });
    const gallery = new Map((data as unknown as { items: Item[] }).items.map((item) => [item.id, item]));
    const shared = latest.filter((item) => gallery.has(item.id));

    expect(shared.length).toBeGreaterThan(0);
    for (const item of shared) expect(item).toEqual(gallery.get(item.id));
  });

  it("ne montre plus les arbres d'un compte suspendu", async () => {
    const planter = await createUser({ first_name: "Jean", last_name: "Mendy" });
    const tree = await insertPlantation(planter.id, { photo: true });
    await approve(tree);
    expect((await read()).map((item) => item.id)).toContain(tree);

    await sql("update public.profiles set status = 'suspended' where id = $1", [planter.id]);

    expect((await read()).map((item) => item.id)).not.toContain(tree);
  });

  it("ne rend jamais plus de douze arbres", async () => {
    expect((await read(5000)).length).toBeLessThanOrEqual(12);
  });
});

describe("accueil : des planteurs", () => {
  type Planter = { id: string; trees: number } & Record<string, unknown>;
  const read = async () => {
    const { data, error } = await anonClient().rpc("featured_planters", { how_many: 24 });
    expect(error).toBeNull();
    return data as unknown as Planter[];
  };

  it("montre les comptes actifs qui ont des arbres approuvés, les plus engagés d'abord", async () => {
    const many = await createUser({ first_name: "Aïssatou", last_name: "Ba" });
    const none = await createUser({ first_name: "Pierre", last_name: "Manga" });
    for (let index = 0; index < 3; index += 1) await insertPlantation(many.id, { status: "approved" });
    await insertPlantation(none.id);

    const planters = await read();
    const trees = planters.map((planter) => planter.trees);

    expect(planters.find((planter) => planter.id === many.id)?.trees).toBe(3);
    expect(planters.map((planter) => planter.id)).not.toContain(none.id);
    expect(trees).toEqual([...trees].sort((a, b) => b - a));
    // Rien de plus que ce que montre un profil public.
    expect(Object.keys(planters[0]!).sort()).toEqual(["avatar_path", "first_name", "id", "last_name", "trees"]);
  });

  it("retire un compte suspendu", async () => {
    const planter = await createUser({ first_name: "Ousmane", last_name: "Goudiaby" });
    for (let index = 0; index < 40; index += 1) await insertPlantation(planter.id, { status: "approved" });
    expect((await read()).map((row) => row.id)).toContain(planter.id);

    await sql("update public.profiles set status = 'suspended' where id = $1", [planter.id]);

    expect((await read()).map((row) => row.id)).not.toContain(planter.id);
  });
});
