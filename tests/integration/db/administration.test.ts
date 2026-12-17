/**
 * Ce que la migration de l'administration fait tenir par la base elle-même : compteurs de la
 * modération, interdiction de valider son propre arbre, photos d'un compte suspendu, sessions.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  anonClient,
  cleanup,
  closePool,
  createActor,
  createUser,
  expectPermissionDenied,
  insertPlantation,
  service,
  sql,
  type Actor,
} from "./helpers/db";
import { drift } from "./helpers/drift";

afterAll(async () => {
  await cleanup();
  await sql("select public.rebuild_stats()");
  await closePool();
});

type Counters = { pending: number; rejected: number; flagged: number; users: number };

async function counters(): Promise<Counters> {
  const [row] = await sql<Record<keyof Counters, string>>(
    `select pending_count as pending, rejected_count as rejected,
            flagged_count as flagged, users_count as users
       from public.stats_moderation`,
  );
  return {
    pending: Number(row!.pending),
    rejected: Number(row!.rejected),
    flagged: Number(row!.flagged),
    users: Number(row!.users),
  };
}

describe("compteurs de la modération", () => {
  let owner: Actor;

  beforeAll(async () => {
    owner = await createActor();
    await sql("select public.rebuild_stats()");
  });

  it.each(["pending", "rejected", "flagged"] as const)("un arbre posé en « %s » est compté là", async (status) => {
    const before = await counters();
    const id = await insertPlantation(owner.id, { status });

    expect(await counters()).toEqual({ ...before, [status]: before[status] + 1 });

    await sql("delete from public.plantations where id = $1", [id]);
    expect(await counters()).toEqual(before);
  });

  it("une décision déplace l'arbre d'un compteur à l'autre", async () => {
    const before = await counters();
    const id = await insertPlantation(owner.id);
    const move = (status: string) => sql("update public.plantations set status = $2 where id = $1", [id, status]);

    await move("rejected");
    expect(await counters()).toEqual({ ...before, rejected: before.rejected + 1 });
    await move("flagged");
    expect(await counters()).toEqual({ ...before, flagged: before.flagged + 1 });
    await move("approved");
    expect(await counters()).toEqual(before);
    await move("pending");
    expect(await counters()).toEqual({ ...before, pending: before.pending + 1 });
    expect(await drift()).toEqual([]);
  });

  it("modifier autre chose que l'état ne change rien", async () => {
    const id = await insertPlantation(owner.id);
    const before = await counters();

    await sql("update public.plantations set city = 'Diannah' where id = $1", [id]);

    expect(await counters()).toEqual(before);
  });

  it("les comptes sont comptés à leur création et à leur suppression", async () => {
    const before = await counters();

    const { id } = await createUser();
    expect((await counters()).users).toBe(before.users + 1);

    await sql("delete from auth.users where id = $1", [id]);
    expect((await counters()).users).toBe(before.users);
  });

  it("rebuild_stats les remet d'aplomb", async () => {
    await insertPlantation(owner.id, { status: "flagged" });
    await sql(
      "update public.stats_moderation set pending_count = 999, rejected_count = 999, flagged_count = 999, users_count = 999",
    );

    await sql("select public.rebuild_stats()");

    expect(await drift()).toEqual([]);
  });

  it("un visiteur n'en lit rien", async () => {
    const { data, error } = await anonClient().from("stats_moderation").select("*");
    expect(data).toBeNull();
    expectPermissionDenied(error);
  });
});

describe("valider son propre arbre", () => {
  const approve = (by: Actor, id: string) =>
    by.client.from("plantations").update({ status: "approved" }).eq("id", id).select("id");

  it.each(["moderator", "admin"] as const)("est refusé à un %s, même avec son propre jeton", async (role) => {
    const actor = await createActor([role]);
    const id = await insertPlantation(actor.id);

    const { error } = await approve(actor, id);

    expectPermissionDenied(error);
    expect(await sql("select status from public.plantations where id = $1", [id])).toEqual([{ status: "pending" }]);
  });

  it("est permis à un superadministrateur", async () => {
    const actor = await createActor(["superadmin"]);
    const id = await insertPlantation(actor.id);

    const { data, error } = await approve(actor, id);

    expect(error).toBeNull();
    expect(data).toEqual([{ id }]);
  });

  it("ne gêne ni l'arbre d'un autre, ni les autres décisions sur le sien", async () => {
    const [actor, other] = await Promise.all([createActor(["moderator"]), createActor()]);
    const theirs = await insertPlantation(other.id);
    const own = await insertPlantation(actor.id);

    expect((await approve(actor, theirs)).error).toBeNull();
    const rejected = await actor.client
      .from("plantations")
      .update({ status: "rejected", moderation_note: "photo floue" })
      .eq("id", own)
      .select("id");
    expect(rejected.error).toBeNull();
    expect(rejected.data).toEqual([{ id: own }]);
  });
});

describe("vue publique", () => {
  async function approvedWithPhoto(owner: Actor) {
    const id = await insertPlantation(owner.id);
    const paths = { thumbnail: `${owner.id}/${id}/480.webp`, medium: `${owner.id}/${id}/960.webp` };
    const [photo] = await sql<{ id: string }>(
      `insert into public.plantation_photos
         (plantation_id, storage_path, thumbnail_path, medium_path, width, height, size_bytes)
       values ($1, $3, $2, $3, 960, 720, 1000) returning id`,
      [id, paths.thumbnail, paths.medium],
    );
    await sql("update public.plantations set primary_photo_id = $2, status = 'approved' where id = $1", [id, photo!.id]);
    return { id, paths };
  }

  const photoOf = (id: string) =>
    anonClient().from("public_plantations").select("photo_thumbnail_path, photo_medium_path").eq("id", id).single();

  it("cache les chemins des photos d'un compte suspendu, puis les rend à sa réactivation", async () => {
    const owner = await createActor();
    const { id, paths } = await approvedWithPhoto(owner);
    const shown = { photo_thumbnail_path: paths.thumbnail, photo_medium_path: paths.medium };
    expect((await photoOf(id)).data).toEqual(shown);

    await sql("update public.profiles set status = 'suspended' where id = $1", [owner.id]);
    const hidden = await photoOf(id);
    expect(hidden.data).toEqual({ photo_thumbnail_path: null, photo_medium_path: null });
    const whole = await anonClient().from("public_plantations").select("*").eq("id", id).single();
    expect(JSON.stringify(whole.data)).not.toContain(owner.id);

    await sql("update public.profiles set status = 'active' where id = $1", [owner.id]);
    expect((await photoOf(id)).data).toEqual(shown);
  });

  it("garde la photo d'un arbre dont l'auteur a supprimé son compte", async () => {
    const owner = await createActor();
    const { id, paths } = await approvedWithPhoto(owner);

    await sql("delete from auth.users where id = $1", [owner.id]);

    expect((await photoOf(id)).data?.photo_medium_path).toBe(paths.medium);
    await sql("delete from public.plantations where id = $1", [id]);
  });
});

describe("close_user_sessions", () => {
  const sessionsOf = async (id: string) =>
    (await sql<{ n: number }>("select count(*)::int as n from auth.sessions where user_id = $1", [id]))[0]!.n;

  it("ferme les sessions de ce compte, et d'aucun autre", async () => {
    const [target, bystander] = await Promise.all([createActor(), createActor()]);
    expect(await sessionsOf(target.id)).toBeGreaterThan(0);

    const { error } = await service.rpc("close_user_sessions", { p_user_id: target.id });

    expect(error).toBeNull();
    expect(await sessionsOf(target.id)).toBe(0);
    expect(await sessionsOf(bystander.id)).toBeGreaterThan(0);
    // Le jeton n'ouvre plus rien auprès de Supabase Auth.
    expect((await target.client.auth.getUser()).data.user).toBeNull();
  });

  it("n'est pas appelable depuis le navigateur, même par un superadministrateur", async () => {
    const actor = await createActor(["superadmin"]);
    const { error } = await actor.client.rpc("close_user_sessions", { p_user_id: actor.id });
    expectPermissionDenied(error);
  });
});

describe("user_id_by_email", () => {
  it("retrouve un compte, sans tenir compte des majuscules", async () => {
    const { id, email } = await createUser();
    const { data, error } = await service.rpc("user_id_by_email", { p_email: email.toUpperCase() });
    expect(error).toBeNull();
    expect(data).toBe(id);
  });

  it("ne trouve rien pour une adresse inconnue", async () => {
    const { data, error } = await service.rpc("user_id_by_email", { p_email: `${randomUUID()}@plantelemonde.test` });
    expect(error).toBeNull();
    expect(data).toBeNull();
  });

  it("n'est pas appelable depuis le navigateur, même par un superadministrateur", async () => {
    const actor = await createActor(["superadmin"]);
    const { error } = await actor.client.rpc("user_id_by_email", { p_email: actor.email });
    expectPermissionDenied(error);
  });
});
