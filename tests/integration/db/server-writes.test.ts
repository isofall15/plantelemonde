/**
 * Les décisions sensibles ne s'écrivent que par le serveur, qui les inscrit au journal d'audit :
 * modération, suppression d'un arbre, suspension d'un compte, rôles. Le jeton d'une personne de
 * l'équipe, utilisé directement contre la base, ne suffit plus.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  anonClient,
  cleanup,
  closePool,
  createActor,
  expectPermissionDenied,
  insertPlantation,
  service,
  sql,
  type Actor,
  type Client,
} from "./helpers/db";

let planter: Actor;
let moderator: Actor;
let admin: Actor;
let superadmin: Actor;

beforeAll(async () => {
  [planter, moderator, admin, superadmin] = await Promise.all([
    createActor(),
    createActor(["moderator"]),
    createActor(["admin"]),
    createActor(["superadmin"]),
  ]);
});

afterAll(async () => {
  await cleanup();
  await closePool();
});

const tree = async (id: string) =>
  (await sql("select status, moderation_note, approved_by from public.plantations where id = $1", [id]))[0];
const updatedAt = async (id: string) =>
  (await sql<{ seen: string }>("select updated_at::text as seen from public.plantations where id = $1", [id]))[0]!.seen;
const holds = async (id: string, role: string) =>
  (await sql("select 1 from public.user_roles where user_id = $1 and role = $2", [id, role])).length > 0;
const statusOf = async (id: string) =>
  (await sql<{ status: string }>("select status from public.profiles where id = $1", [id]))[0]!.status;

describe("le jeton d'une personne de l'équipe ne suffit plus", () => {
  it.each([
    ["modérateur", () => moderator],
    ["administrateur", () => admin],
    ["superadministrateur", () => superadmin],
  ])("un %s ne décide pas directement en base", async (_label, who) => {
    const id = await insertPlantation(planter.id);

    await who().client.from("plantations").update({ status: "approved" }).eq("id", id);
    await who().client.from("plantations").update({ status: "rejected", moderation_note: "non" }).eq("id", id);
    await who().client.from("plantations").delete().eq("id", id);

    expect(await tree(id)).toEqual({ status: "pending", moderation_note: null, approved_by: null });
  });

  it("une personne de l'équipe ne décide pas non plus de son propre arbre", async () => {
    const id = await insertPlantation(moderator.id);
    const { error } = await moderator.client.from("plantations").update({ status: "rejected" }).eq("id", id);
    expectPermissionDenied(error);
  });

  it.each([
    ["administrateur", () => admin],
    ["superadministrateur", () => superadmin],
  ])("un %s ne touche directement ni à un rôle ni à un statut", async (_label, who) => {
    const target = await createActor(["moderator"]);

    const granted = await who().client.from("user_roles").insert({ user_id: target.id, role: "seller", assigned_by: who().id });
    const revoked = await who().client.from("user_roles").delete().eq("user_id", target.id).eq("role", "moderator");
    await who().client.from("profiles").update({ status: "suspended" }).eq("id", target.id);

    expectPermissionDenied(granted.error);
    expectPermissionDenied(revoked.error);
    expect(await holds(target.id, "moderator")).toBe(true);
    expect(await statusOf(target.id)).toBe("active");
  });
});

describe("les fonctions du serveur", () => {
  const nil = "00000000-0000-4000-8000-000000000000";
  const calls: [string, (client: Client) => PromiseLike<{ error: { code?: string } | null }>][] = [
    [
      "moderate_plantation",
      (client) =>
        client.rpc("moderate_plantation", { p_id: nil, p_actor_id: nil, p_status: "approved", p_seen_at: new Date().toISOString() }),
    ],
    ["remove_plantation", (client) => client.rpc("remove_plantation", { p_id: nil, p_actor_id: nil, p_seen_at: new Date().toISOString() })],
    ["set_account_status", (client) => client.rpc("set_account_status", { p_actor_id: nil, p_id: nil, p_from: "active", p_to: "suspended" })],
    ["grant_role", (client) => client.rpc("grant_role", { p_actor_id: nil, p_user_id: nil, p_role: "moderator" })],
    ["revoke_role", (client) => client.rpc("revoke_role", { p_actor_id: nil, p_user_id: nil, p_role: "moderator" })],
  ];

  it.each(calls)("%s n'est appelable ni par un visiteur ni par un superadministrateur", async (_name, call) => {
    expectPermissionDenied((await call(anonClient())).error);
    expectPermissionDenied((await call(superadmin.client)).error);
  });

  it("une décision exige un rôle de modération", async () => {
    const id = await insertPlantation(planter.id);
    const { error } = await service.rpc("moderate_plantation", {
      p_id: id,
      p_actor_id: planter.id,
      p_status: "approved",
      p_seen_at: await updatedAt(id),
    });
    expectPermissionDenied(error);
    expect(await tree(id)).toMatchObject({ status: "pending" });
  });

  it("une approbation dit qui l'a prise, et l'historique aussi", async () => {
    const id = await insertPlantation(planter.id);
    const written = await service.rpc("moderate_plantation", {
      p_id: id,
      p_actor_id: moderator.id,
      p_status: "approved",
      p_seen_at: await updatedAt(id),
    });

    expect(written).toMatchObject({ error: null, data: true });
    expect(await tree(id)).toMatchObject({ status: "approved", approved_by: moderator.id });
    expect(await sql("select actor_id from public.plantation_history where plantation_id = $1", [id])).toEqual([
      { actor_id: moderator.id },
    ]);
  });

  it("rien n'est écrit si la déclaration a changé depuis qu'elle a été affichée", async () => {
    const id = await insertPlantation(planter.id);
    const stale = "2000-01-01T00:00:00Z";

    const decided = await service.rpc("moderate_plantation", { p_id: id, p_actor_id: moderator.id, p_status: "approved", p_seen_at: stale });
    const removed = await service.rpc("remove_plantation", { p_id: id, p_actor_id: moderator.id, p_seen_at: stale });

    expect([decided.data, removed.data]).toEqual([false, false]);
    expect(await tree(id)).toMatchObject({ status: "pending" });
  });

  it.each([
    ["un modérateur", false, () => moderator],
    ["un superadministrateur", true, () => superadmin],
  ])("%s approuve son propre arbre : %s", async (_label, allowed, who) => {
    const id = await insertPlantation(who().id);
    const { error } = await service.rpc("moderate_plantation", {
      p_id: id,
      p_actor_id: who().id,
      p_status: "approved",
      p_seen_at: await updatedAt(id),
    });
    expect(error?.code ?? null).toBe(allowed ? null : "42501");
  });

  it("le dernier superadministrateur garde son rôle", async () => {
    // Les autres fichiers de test en créent aussi : la règle est vérifiée dans une transaction
    // annulée, où ce compte est rendu seul.
    const client = await (await import("./helpers/db")).pool.connect();
    try {
      await client.query("begin");
      await client.query("delete from public.user_roles where role = 'superadmin' and user_id <> $1", [superadmin.id]);
      await expect(client.query("select public.revoke_role($1, $1, 'superadmin')", [superadmin.id])).rejects.toMatchObject({
        code: "PL409",
      });
    } finally {
      await client.query("rollback");
      client.release();
    }
  });
});
