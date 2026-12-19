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
  type AppRole,
} from "./helpers/db";

let user: Actor;
let admin: Actor;
let otherAdmin: Actor;
let superadmin: Actor;
let otherSuperadmin: Actor;

beforeAll(async () => {
  [user, admin, otherAdmin, superadmin, otherSuperadmin] = await Promise.all([
    createActor(),
    createActor(["admin"]),
    createActor(["admin"]),
    createActor(["superadmin"]),
    createActor(["superadmin"]),
  ]);
});

afterAll(async () => {
  await cleanup();
  await closePool();
});

const statusOf = async (id: string) =>
  (await sql<{ status: string }>("select status from public.profiles where id = $1", [id]))[0]
    ?.status;

const holds = async (id: string, role: AppRole) =>
  (await sql("select 1 from public.user_roles where user_id = $1 and role = $2", [id, role]))
    .length > 0;

// Rôles et statuts s'écrivent par le serveur, qui annonce la personne qui décide ; la base vérifie
// ce qu'elle a le droit de faire. Les écritures directes sont refusées (server-writes.test.ts).
const grant = (by: Actor, to: string, role: AppRole) =>
  service.rpc("grant_role", { p_actor_id: by.id, p_user_id: to, p_role: role });

const revoke = (by: Actor, from: string, role: AppRole) =>
  service.rpc("revoke_role", { p_actor_id: by.id, p_user_id: from, p_role: role });

describe("attribution des rôles", () => {
  it.each(["planter", "seller", "moderator", "admin", "superadmin"] as const)(
    "un utilisateur ne peut pas s'attribuer %s",
    async (role) => {
      const { error } = await grant(user, user.id, role);
      expectPermissionDenied(error);
      expect(await holds(user.id, role)).toBe(false);
    },
  );

  it.each(["admin", "superadmin"] as const)("un administrateur ne peut pas attribuer %s", async (role) => {
    const { error } = await grant(admin, user.id, role);
    expectPermissionDenied(error);
    expect(await holds(user.id, role)).toBe(false);
  });

  it("un administrateur ne peut pas se promouvoir superadministrateur", async () => {
    const { error } = await grant(otherAdmin, otherAdmin.id, "superadmin");
    expectPermissionDenied(error);
    expect(await holds(otherAdmin.id, "superadmin")).toBe(false);
  });

  it.each(["moderator", "seller"] as const)("un administrateur peut attribuer %s", async (role) => {
    const target = await createActor();
    expect((await grant(admin, target.id, role)).error).toBeNull();
    expect(await holds(target.id, role)).toBe(true);
  });

  it.each(["admin", "superadmin"] as const)("un superadministrateur peut attribuer %s", async (role) => {
    const target = await createActor();
    expect((await grant(superadmin, target.id, role)).error).toBeNull();
    expect(await holds(target.id, role)).toBe(true);
  });

  it("l'attribution est signée par la personne qui décide, jamais par une autre", async () => {
    const target = await createActor();
    const forged = await admin.client
      .from("user_roles")
      .insert({ user_id: target.id, role: "seller", assigned_by: superadmin.id });
    expectPermissionDenied(forged.error);

    await grant(admin, target.id, "seller");
    expect(
      await sql("select assigned_by from public.user_roles where user_id = $1 and role = 'seller'", [target.id]),
    ).toEqual([{ assigned_by: admin.id }]);
  });

  it("un administrateur suspendu ne peut plus attribuer de rôle", async () => {
    const suspended = await createActor(["admin"]);
    const target = await createActor();
    await sql("update public.profiles set status = 'suspended' where id = $1", [suspended.id]);
    const { error } = await grant(suspended, target.id, "moderator");
    expectPermissionDenied(error);
  });
});

describe("retrait des rôles", () => {
  it("un administrateur ne peut pas retirer admin à un autre administrateur", async () => {
    await revoke(admin, otherAdmin.id, "admin");
    expect(await holds(otherAdmin.id, "admin")).toBe(true);
  });

  it("un administrateur ne peut retirer aucun rôle à un superadministrateur", async () => {
    await revoke(admin, superadmin.id, "superadmin");
    await revoke(admin, superadmin.id, "user");
    expect(await holds(superadmin.id, "superadmin")).toBe(true);
    expect(await holds(superadmin.id, "user")).toBe(true);
  });

  it("un superadministrateur suspendu reste protégé d'un administrateur", async () => {
    const target = await createActor(["superadmin"]);
    await sql("update public.profiles set status = 'suspended' where id = $1", [target.id]);
    await revoke(admin, target.id, "user");
    expect(await holds(target.id, "user")).toBe(true);
  });

  it("un superadministrateur peut retirer admin", async () => {
    const target = await createActor(["admin"]);
    expect((await revoke(superadmin, target.id, "admin")).error).toBeNull();
    expect(await holds(target.id, "admin")).toBe(false);
  });
});

describe("suspension", () => {
  const suspend = (by: Actor, id: string) =>
    service.rpc("set_account_status", { p_actor_id: by.id, p_id: id, p_from: "active", p_to: "suspended" });
  const reactivate = (by: Actor, id: string) =>
    service.rpc("set_account_status", { p_actor_id: by.id, p_id: id, p_from: "suspended", p_to: "active" });

  it("un utilisateur ne peut pas changer son propre statut", async () => {
    const { error } = await suspend(user, user.id);
    expectPermissionDenied(error);
    expect(await statusOf(user.id)).toBe("active");
  });

  it("un administrateur suspend puis réactive un compte", async () => {
    const target = await createActor();
    expect((await suspend(admin, target.id)).error).toBeNull();
    expect(await statusOf(target.id)).toBe("suspended");
    const back = await reactivate(admin, target.id);
    expect(back.error).toBeNull();
    expect(await statusOf(target.id)).toBe("active");
  });

  it("un administrateur ne peut pas suspendre un superadministrateur", async () => {
    const { error } = await suspend(admin, superadmin.id);
    expectPermissionDenied(error);
    expect(await statusOf(superadmin.id)).toBe("active");
  });

  it("un superadministrateur ne peut pas suspendre un autre superadministrateur", async () => {
    const { error } = await suspend(superadmin, otherSuperadmin.id);
    expectPermissionDenied(error);
    expect(await statusOf(otherSuperadmin.id)).toBe("active");
  });

  it("un administrateur ne peut pas suspendre un autre administrateur", async () => {
    const { error } = await suspend(admin, otherAdmin.id);
    expectPermissionDenied(error);
    expect(await statusOf(otherAdmin.id)).toBe("active");
  });

  it("un administrateur ne peut pas réactiver un administrateur suspendu", async () => {
    const target = await createActor(["admin"]);
    await sql("update public.profiles set status = 'suspended' where id = $1", [target.id]);
    const { error } = await reactivate(admin, target.id);
    expectPermissionDenied(error);
    expect(await statusOf(target.id)).toBe("suspended");
  });

  it("un superadministrateur suspend puis réactive un administrateur", async () => {
    const target = await createActor(["admin"]);
    expect((await suspend(superadmin, target.id)).error).toBeNull();
    expect(await statusOf(target.id)).toBe("suspended");
    const back = await reactivate(superadmin, target.id);
    expect(back.error).toBeNull();
    expect(await statusOf(target.id)).toBe("active");
  });

  it("un compte suspendu ne peut ni modifier son profil ni se réactiver", async () => {
    const target = await createActor();
    expect((await suspend(admin, target.id)).error).toBeNull();
    await target.client.from("profiles").update({ bio: "toujours là" }).eq("id", target.id);
    await target.client.from("profiles").update({ status: "active" }).eq("id", target.id);
    expect(await sql("select bio, status from public.profiles where id = $1", [target.id])).toEqual([
      { bio: null, status: "suspended" },
    ]);
  });

  it.each([
    ["prénom", { first_name: "Imposteur" }],
    ["biographie", { bio: "Texte posé par un tiers" }],
    ["avatar", { avatar_path: null, city: "Ailleurs" }],
  ])("un administrateur ne réécrit pas %s d'autrui", async (_label, changes) => {
    const read = () => sql("select first_name, bio, city, avatar_path from public.profiles where id = $1", [user.id]);
    const before = await read();
    const { data, error } = await admin.client.from("profiles").update(changes).eq("id", user.id).select("id");
    expect({ data, error }).toEqual({ data: [], error: null });
    expect(await read()).toEqual(before);
  });
});

describe("modifier son profil", () => {
  it("accepte les champs éditables et déduit le continent", async () => {
    const actor = await createActor();
    const { error } = await actor.client
      .from("profiles")
      .update({ first_name: "Fatou", city: "Kafountine", country_code: "SN", locale: "en" })
      .eq("id", actor.id);
    expect(error).toBeNull();
    expect(
      await sql("select first_name, city, continent_code, locale from public.profiles where id = $1", [
        actor.id,
      ]),
    ).toEqual([{ first_name: "Fatou", city: "Kafountine", continent_code: "AF", locale: "en" }]);
  });

  it.each([
    ["approved_trees_count", { approved_trees_count: 999 }],
    ["continent_code", { continent_code: "AS" }],
    ["created_at", { created_at: "2000-01-01T00:00:00Z" }],
    ["id", { id: "00000000-0000-4000-8000-00000000abcd" }],
  ])("refuse de modifier %s", async (_column, changes) => {
    const { error } = await user.client
      .from("profiles")
      .update(changes as never)
      .eq("id", user.id);
    expectPermissionDenied(error);
  });

  it("refuse une biographie de 501 caractères", async () => {
    const { error } = await user.client
      .from("profiles")
      .update({ bio: "a".repeat(501) })
      .eq("id", user.id);
    expect(error?.code).toBe("23514");
  });

  it.each(["autre-dossier/photo.webp", "../photo.webp"])(
    "refuse un avatar hors de son dossier : %s",
    async (path) => {
      const { error } = await user.client
        .from("profiles")
        .update({ avatar_path: path })
        .eq("id", user.id);
      expect(error?.code).toBe("23514");
    },
  );

  it("refuse un avatar qui remonte depuis son propre dossier", async () => {
    const { error } = await user.client
      .from("profiles")
      .update({ avatar_path: `${user.id}/../${admin.id}/photo.webp` })
      .eq("id", user.id);
    expect(error?.code).toBe("23514");
  });
});

describe("profils publics", () => {
  const publicProfile = (id: string) =>
    anonClient().from("public_profiles").select("*").eq("id", id);

  it("n'existent pas avant le premier arbre approuvé", async () => {
    const actor = await createActor();
    expect((await publicProfile(actor.id)).data).toEqual([]);

    await insertPlantation(actor.id, { status: "pending" });
    await insertPlantation(actor.id, { status: "rejected" });
    expect((await publicProfile(actor.id)).data).toEqual([]);
  });

  it("apparaissent au premier arbre approuvé, et disparaissent avec le dernier", async () => {
    const actor = await createActor();
    const id = await insertPlantation(actor.id, { status: "approved" });
    expect((await publicProfile(actor.id)).data).toEqual([expect.objectContaining({ approved_trees_count: 1 })]);

    await sql("update public.plantations set status = 'flagged' where id = $1", [id]);
    expect((await publicProfile(actor.id)).data).toEqual([]);
  });

  it("n'exposent que les colonnes non sensibles", async () => {
    await insertPlantation(user.id, { status: "approved" });
    const { data, error } = await publicProfile(user.id);
    expect(error).toBeNull();
    expect(Object.keys(data![0]!).sort()).toEqual(
      [
        "id",
        "first_name",
        "last_name",
        "country_code",
        "continent_code",
        "city",
        "bio",
        "avatar_path",
        "approved_trees_count",
        "created_at",
      ].sort(),
    );
    expect(JSON.stringify(data)).not.toContain(user.email);
  });

  it("ne montrent pas un compte suspendu", async () => {
    const actor = await createActor();
    await insertPlantation(actor.id, { status: "approved" });
    expect((await publicProfile(actor.id)).data).toHaveLength(1);

    await sql("update public.profiles set status = 'suspended' where id = $1", [actor.id]);
    expect((await publicProfile(actor.id)).data).toEqual([]);
  });

  it("ne permettent pas d'écrire dans la table à travers la vue", async () => {
    const { error } = await anonClient()
      .from("public_profiles")
      .update({ bio: "par la fenêtre" })
      .eq("id", user.id);
    expectPermissionDenied(error);
  });

  it("la table elle-même est fermée aux visiteurs", async () => {
    const { error } = await anonClient().from("profiles").select("id");
    expectPermissionDenied(error);
  });
});
