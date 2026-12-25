/**
 * Ce que les actions de l'administration font réellement, contre le Supabase local : compteurs,
 * photos, notifications, journal d'audit, sessions, et ce que les écrans lisent.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";

import {
  getAccountDetails,
  listAccounts,
  reactivateAccount,
  revokeRole,
  suspendAccount,
} from "@/services/admin/accounts";
import { confirmIdentityAction, removePlantationAction, revokeRoleAction } from "@/services/admin/actions";
import { getAdminOverview } from "@/services/admin/overview";
import { listQueue, queueNeighbours } from "@/services/admin/queue";
import { getReviewDetails } from "@/services/admin/review";
import type { CurrentUser } from "@/lib/auth/current-user";
import { listModerationNotifications } from "@/services/dashboard/notifications";

import { anonClient, cleanup, closePool, insertPlantation, PASSWORD, sql, treeTypeId, type AppRole } from "../db/helpers/db";
import { drift } from "../db/helpers/drift";
import {
  auditOf,
  decide,
  filesIn,
  person,
  publicFileExists,
  requestAs,
  requestHeaders,
  seenAt,
  statusOf,
  treeWithPhoto,
  type Incoming,
  type Person,
} from "./helpers";

const incoming = vi.hoisted((): Incoming => ({ cookies: [], ip: "10.0.0.1" }));

vi.mock("next/headers", () => ({
  headers: async () => requestHeaders(incoming),
  cookies: async () => ({
    getAll: () => incoming.cookies,
    set: () => {},
    delete: () => {},
  }),
}));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));

const config = inject("supabase");

let planter: Person;
let moderator: Person;
let admin: Person;
let superadmin: Person;

const userOf = (who: Person, ...roles: AppRole[]): CurrentUser => ({
  id: who.id,
  email: who.email,
  status: "active",
  roles: ["user", ...roles],
});
const asModerator = () => {
  requestAs(incoming, moderator);
  return userOf(moderator, "moderator");
};
const asAdmin = () => {
  requestAs(incoming, admin);
  return userOf(admin, "admin");
};
const asSuperadmin = () => {
  requestAs(incoming, superadmin);
  return userOf(superadmin, "superadmin");
};

async function approvedTotal(): Promise<number> {
  return Number((await sql<{ n: string }>("select approved_count as n from public.stats_global"))[0]!.n);
}

async function notificationsOf(plantationId: string): Promise<string[]> {
  const rows = await sql<{ type: string }>(
    "select type from public.notifications where payload ->> 'plantation_id' = $1 order by created_at",
    [plantationId],
  );
  return rows.map((row) => row.type);
}

beforeAll(async () => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", config.apiUrl);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", config.anonKey);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", config.serviceRoleKey);
  vi.stubEnv("IP_HASH_SALT", `sel-${randomUUID()}`);
  vi.stubEnv("VERCEL", "1");

  [planter, moderator, admin, superadmin] = await Promise.all([
    person(),
    person(["moderator"]),
    person(["admin"]),
    person(["superadmin"]),
  ]);
  // Les gestes sensibles redemandent le mot de passe (matrix.test.ts le vérifie) : ici, il est donné.
  for (const who of [moderator, admin, superadmin]) {
    requestAs(incoming, who);
    expect(await confirmIdentityAction({ password: PASSWORD })).toMatchObject({ ok: true });
  }
  await sql("select public.rebuild_stats()");
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await cleanup();
  await sql("select public.rebuild_stats()");
  await closePool();
});

describe("décisions", () => {
  it("approuver : compteurs, photo publique, notification, journal", async () => {
    const tree = await treeWithPhoto(planter.id);
    const before = await approvedTotal();

    expect((await decide(incoming, moderator, tree.id, { action: "approve" })).status).toBe(200);

    expect(await approvedTotal()).toBe(before + 1);
    expect(await drift()).toEqual([]);
    expect(await publicFileExists(tree.paths.medium)).toBe(true);
    expect(await publicFileExists(tree.paths.thumbnail)).toBe(true);
    expect(await notificationsOf(tree.id)).toEqual(["plantation.approved"]);
    expect(await auditOf("plantation.approve", tree.id)).toEqual([
      { actor_id: moderator.id, metadata: { from: "pending", to: "approved" } },
    ]);
  });

  it("approuver deux fois ne compte, ne prévient et n'inscrit qu'une fois", async () => {
    const tree = await treeWithPhoto(planter.id);
    expect((await decide(incoming, moderator, tree.id, { action: "approve" })).status).toBe(200);
    const total = await approvedTotal();

    expect(await decide(incoming, moderator, tree.id, { action: "approve" })).toEqual({ status: 409, code: "CONFLICT" });

    expect(await approvedTotal()).toBe(total);
    expect(await notificationsOf(tree.id)).toEqual(["plantation.approved"]);
    expect(await auditOf("plantation.approve", tree.id)).toHaveLength(1);
    expect(await publicFileExists(tree.paths.medium)).toBe(true);
  });

  it.each([
    ["refuser", { action: "reject", reason: "On ne voit pas l'arbre." }, "plantation.reject", "plantation.rejected"],
    [
      "demander une correction",
      { action: "request_correction", message: "Quelle ville ?" },
      "plantation.request_correction",
      "plantation.correction_requested",
    ],
  ])("%s : le planteur est prévenu, le motif va au journal, et pas deux fois", async (_name, body, action, type) => {
    const tree = await treeWithPhoto(planter.id);

    expect((await decide(incoming, moderator, tree.id, body)).status).toBe(200);
    expect(await decide(incoming, moderator, tree.id, body)).toEqual({ status: 409, code: "CONFLICT" });

    expect(await notificationsOf(tree.id)).toEqual([type]);
    const entries = await auditOf(action, tree.id);
    expect(entries).toEqual([
      {
        actor_id: moderator.id,
        metadata: { from: "pending", to: "rejected", reason: "reason" in body ? body.reason : body.message },
      },
    ]);
    expect(await drift()).toEqual([]);
  });

  it("une correction demandée peut finir en refus", async () => {
    const tree = await treeWithPhoto(planter.id);
    expect((await decide(incoming, moderator, tree.id, { action: "request_correction", message: "Floue." })).status).toBe(200);
    expect((await decide(incoming, moderator, tree.id, { action: "reject", reason: "Pas un arbre." })).status).toBe(200);
  });

  it("signaler deux fois : la seconde est refusée", async () => {
    const tree = await treeWithPhoto(planter.id);
    expect((await decide(incoming, moderator, tree.id, { action: "flag", reason: "Photo vue ailleurs." })).status).toBe(200);
    expect(await decide(incoming, moderator, tree.id, { action: "flag" })).toEqual({ status: 409, code: "CONFLICT" });
    expect(await auditOf("plantation.flag", tree.id)).toEqual([
      { actor_id: moderator.id, metadata: { from: "pending", to: "flagged", reason: "Photo vue ailleurs." } },
    ]);
  });
});

describe("valider son propre arbre", () => {
  it.each([
    ["un modérateur", () => moderator],
    ["un administrateur", () => admin],
  ])("est refusé à %s, et sa photo ne part pas en public", async (_name, who) => {
    const tree = await treeWithPhoto(who().id);

    expect(await decide(incoming, who(), tree.id, { action: "approve" })).toEqual({ status: 403, code: "FORBIDDEN" });

    expect(await statusOf(tree.id)).toBe("pending");
    expect(await filesIn("plantation-public", who().id, tree.id)).toEqual([]);
  });

  it("est permis à un superadministrateur, et le journal le dit", async () => {
    const tree = await treeWithPhoto(superadmin.id);

    expect((await decide(incoming, superadmin, tree.id, { action: "approve" })).status).toBe(200);

    expect(await auditOf("plantation.approve", tree.id)).toEqual([
      { actor_id: superadmin.id, metadata: { from: "pending", to: "approved", self: true } },
    ]);
  });
});

describe("supprimer une publication frauduleuse", () => {
  it("retire l'arbre, ses fichiers des deux buckets et un au compteur, prévient avec le motif", async () => {
    const tree = await treeWithPhoto(planter.id);
    expect((await decide(incoming, moderator, tree.id, { action: "approve" })).status).toBe(200);
    const before = await approvedTotal();
    const seen_at = await seenAt(tree.id);

    requestAs(incoming, moderator);
    const result = await removePlantationAction({ id: tree.id, seen_at, reason: "Photo prise sur Internet.", confirm: true });

    expect(result).toEqual({ ok: true, data: null });
    expect(await statusOf(tree.id)).toBeUndefined();
    expect(await approvedTotal()).toBe(before - 1);
    expect(await drift()).toEqual([]);
    expect(await filesIn("plantation-pending", planter.id, tree.id)).toEqual([]);
    expect(await filesIn("plantation-public", planter.id, tree.id)).toEqual([]);
    expect(await auditOf("plantation.remove", tree.id)).toEqual([
      { actor_id: moderator.id, metadata: { from: "approved", reason: "Photo prise sur Internet." } },
    ]);

    requestAs(incoming, planter);
    const { items } = await listModerationNotifications(planter.id);
    expect(items.find((item) => item.kind === "removed")).toMatchObject({
      reason: "Photo prise sur Internet.",
      plantationId: null,
    });
  });

  it.each([
    ["sans confirmation", { reason: "Fraude.", confirm: false }],
    ["sans motif", { reason: "   ", confirm: true }],
  ])("%s : refusé, rien ne part", async (_name, input) => {
    const tree = await treeWithPhoto(planter.id);
    const seen_at = await seenAt(tree.id);

    requestAs(incoming, moderator);
    const result = await removePlantationAction({ id: tree.id, seen_at, ...input });

    expect(result).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
    expect(await statusOf(tree.id)).toBe("pending");
  });

  it("modifiée depuis qu'elle a été vue : conflit, rien ne part", async () => {
    const tree = await treeWithPhoto(planter.id);
    const seen_at = await seenAt(tree.id);
    await sql("update public.plantations set city = 'Diannah' where id = $1", [tree.id]);

    requestAs(incoming, moderator);
    const result = await removePlantationAction({ id: tree.id, seen_at, reason: "Fraude.", confirm: true });

    expect(result).toMatchObject({ ok: false, error: { code: "CONFLICT" } });
    expect(await filesIn("plantation-pending", planter.id, tree.id)).toHaveLength(2);
    expect(await auditOf("plantation.remove", tree.id)).toEqual([]);
  });

  it("déjà supprimée : introuvable", async () => {
    requestAs(incoming, moderator);
    const result = await removePlantationAction({
      id: randomUUID(),
      seen_at: new Date().toISOString(),
      reason: "Fraude.",
      confirm: true,
    });
    expect(result).toMatchObject({ ok: false, error: { code: "NOT_FOUND" } });
  });
});

describe("suspension", () => {
  it("ferme les sessions, cache les photos au public, et s'inscrit au journal avec le motif", async () => {
    const target = await person();
    const tree = await treeWithPhoto(target.id);
    expect((await decide(incoming, moderator, tree.id, { action: "approve" })).status).toBe(200);

    await suspendAccount(asAdmin(), { id: target.id, reason: "Faux arbres à répétition." }, new Headers());

    expect((await target.client.auth.getUser()).data.user).toBeNull();
    expect(
      await sql("select count(*)::int as n from auth.sessions where user_id = $1", [target.id]),
    ).toEqual([{ n: 0 }]);
    const published = await anonClient()
      .from("public_plantations")
      .select("planter_id, photo_thumbnail_path, photo_medium_path")
      .eq("id", tree.id)
      .single();
    expect(published.data).toEqual({ planter_id: null, photo_thumbnail_path: null, photo_medium_path: null });
    expect(await auditOf("account.suspend", target.id)).toEqual([
      { actor_id: admin.id, metadata: { reason: "Faux arbres à répétition." } },
    ]);
  });

  it("suspendre deux fois : la seconde est un conflit, sans seconde ligne au journal", async () => {
    const target = await person();
    await suspendAccount(asAdmin(), { id: target.id, reason: "Une fois." }, new Headers());

    await expect(suspendAccount(asAdmin(), { id: target.id, reason: "Deux fois." }, new Headers())).rejects.toMatchObject({
      code: "CONFLICT",
    });

    expect(await auditOf("account.suspend", target.id)).toHaveLength(1);
  });

  it("réactiver rend le compte actif, avec son motif au journal", async () => {
    const target = await person();
    await suspendAccount(asAdmin(), { id: target.id, reason: "Par erreur." }, new Headers());

    await reactivateAccount(asAdmin(), { id: target.id, reason: "C'était une erreur." }, new Headers());

    expect(await sql("select status from public.profiles where id = $1", [target.id])).toEqual([{ status: "active" }]);
    expect(await auditOf("account.reactivate", target.id)).toEqual([
      { actor_id: admin.id, metadata: { reason: "C'était une erreur." } },
    ]);
  });

  it("personne ne se suspend soi-même", async () => {
    await expect(suspendAccount(asSuperadmin(), { id: superadmin.id, reason: "moi" }, new Headers())).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("un compte qui n'existe pas : introuvable", async () => {
    await expect(suspendAccount(asAdmin(), { id: randomUUID(), reason: "personne" }, new Headers())).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("se retirer un rôle", () => {
  it("demande une confirmation", async () => {
    const self = await person(["superadmin", "moderator"]);
    requestAs(incoming, self);
    expect(await confirmIdentityAction({ password: PASSWORD })).toMatchObject({ ok: true });

    const refused = await revokeRoleAction({ id: self.id, role: "moderator" });
    expect(refused).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED", fields: ["confirm_self"] } });
    expect(await sql("select 1 from public.user_roles where user_id = $1 and role = 'moderator'", [self.id])).toHaveLength(1);

    const confirmed = await revokeRoleAction({ id: self.id, role: "moderator", confirm_self: true });
    expect(confirmed).toEqual({ ok: true, data: null });
    expect(await auditOf("role.revoke", self.id)).toEqual([{ actor_id: self.id, metadata: { role: "moderator" } }]);
  });

  it("un rôle que le compte n'a pas : conflit", async () => {
    await expect(
      revokeRole(asSuperadmin(), { id: planter.id, role: "moderator" }, new Headers()),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });
});

describe("file de modération", () => {
  // Tuvalu : aucun autre test n'y plante d'arbre, la file filtrée sur ce pays est à nous seuls.
  const country = "TV";
  const ids: string[] = [];
  let olive: number;

  async function at(minutesAgo: number, fixture: Parameters<typeof insertPlantation>[1] = {}) {
    const id = await insertPlantation(planter.id, { country, ...fixture });
    await sql("update public.plantations set declared_at = now() - make_interval(mins => $2) where id = $1", [id, minutesAgo]);
    return id;
  }

  beforeAll(async () => {
    olive = await treeTypeId("olive");
    ids.push(await at(30), await at(20, { tree: "olive" }), await at(10));
    await sql("update public.plantations set review_reasons = '{country_mismatch}' where id = $1", [ids[2]]);
    ids.push(await at(5, { status: "flagged" }), await at(50, { status: "rejected" }), await at(40, { status: "rejected" }));
  });

  const listed = async (search: Partial<Parameters<typeof listQueue>[1]>, size?: number) =>
    listQueue(asModerator(), { statut: "pending", pays: country, ...search }, "fr", size);

  it("donne les déclarations en attente, de la plus ancienne à la plus récente", async () => {
    expect((await listed({})).items.map((item) => item.id)).toEqual([ids[0], ids[1], ids[2]]);
  });

  it("se lit page par page, sans trou ni doublon", async () => {
    const first = await listed({}, 2);
    expect(first.items.map((item) => item.id)).toEqual([ids[0], ids[1]]);
    const second = await listed({ suite: first.nextCursor! }, 2);
    expect(second.items.map((item) => item.id)).toEqual([ids[2]]);
    expect(second.nextCursor).toBeNull();
  });

  it("revient à la première page quand le curseur est illisible", async () => {
    expect((await listed({ suite: "abîmé" })).items).toHaveLength(3);
  });

  it("se filtre par type d'arbre", async () => {
    expect((await listed({ arbre: olive })).items.map((item) => item.id)).toEqual([ids[1]]);
  });

  it("se filtre sur les localisations à vérifier", async () => {
    const page = await listed({ verifier: "1" });
    expect(page.items.map((item) => [item.id, item.needsCheck])).toEqual([[ids[2], true]]);
  });

  it("montre les signalées à part", async () => {
    expect((await listed({ statut: "flagged" })).items.map((item) => item.id)).toEqual([ids[3]]);
  });

  it("relit les refusées de la plus récente à la plus ancienne", async () => {
    expect((await listed({ statut: "rejected" })).items.map((item) => item.id)).toEqual([ids[5], ids[4]]);
  });

  it("ne dit rien de la personne qui a planté", async () => {
    const page = await listed({});
    expect(JSON.stringify(page)).not.toContain(planter.id);
    expect(JSON.stringify(page)).not.toContain(planter.email);
  });

  it("signe l'adresse de la miniature d'une photo non publiée", async () => {
    const tree = await treeWithPhoto(planter.id, { country });
    const item = (await listed({})).items.find((candidate) => candidate.id === tree.id);

    expect(item?.thumbnailUrl).toContain("/object/sign/plantation-pending/");
    expect((await fetch(item!.thumbnailUrl!)).status).toBe(200);
    await sql("delete from public.plantations where id = $1", [tree.id]);
  });

  it("donne les fiches voisines, avec les mêmes filtres", async () => {
    const viewer = asModerator();
    const search = { statut: "pending" as const, pays: country };
    const position = async (id: string) => ({ id, declaredAt: (await getReviewDetails(viewer, id, "fr"))!.declaredAt });

    expect(await queueNeighbours(viewer, search, await position(ids[0]!))).toEqual({ previous: null, next: ids[1] });
    expect(await queueNeighbours(viewer, search, await position(ids[1]!))).toEqual({ previous: ids[0], next: ids[2] });
    expect(await queueNeighbours(viewer, search, await position(ids[2]!))).toEqual({ previous: ids[1], next: null });
  });

  it("est fermée à qui n'est pas de l'équipe, sans compter sur la page", async () => {
    requestAs(incoming, planter);
    await expect(listQueue(userOf(planter), { statut: "pending" }, "fr")).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("fiche de modération", () => {
  it("montre la position exacte, la photo et la personne qui a planté", async () => {
    const tree = await treeWithPhoto(planter.id, { message: "Devant l'école" });
    await sql("update public.plantations set review_reasons = '{photo_location_mismatch}' where id = $1", [tree.id]);

    const details = await getReviewDetails(asModerator(), tree.id, "fr");

    expect(details).toMatchObject({
      status: "pending",
      tree: "Manguier",
      country: "Sénégal",
      message: "Devant l'école",
      position: { latitude: 12.923456, longitude: -16.743219, source: "gps" },
      reasons: ["photo_location_mismatch"],
      planter: { id: planter.id, name: "Awa Diatta", suspended: false },
      own: false,
      can: { approve: true, reject: true, requestCorrection: true, flag: true },
    });
    expect((await fetch(details!.photo!.mediumUrl)).status).toBe(200);
  });

  it("raconte les modifications, de la plus récente à la plus ancienne", async () => {
    const tree = await treeWithPhoto(planter.id);
    expect((await decide(incoming, moderator, tree.id, { action: "request_correction", message: "Quelle ville ?" })).status).toBe(200);
    expect((await decide(incoming, moderator, tree.id, { action: "approve" })).status).toBe(200);

    const details = await getReviewDetails(asModerator(), tree.id, "fr");

    expect(details?.history.map(({ by, name, previousStatus }) => ({ by, name, previousStatus }))).toEqual([
      { by: "staff", name: "Awa Diatta", previousStatus: "correction" },
      { by: "staff", name: "Awa Diatta", previousStatus: "pending" },
    ]);
    expect(details?.history[1]?.fields).toEqual(expect.arrayContaining(["status", "note"]));
  });

  it("ne propose pas de valider son propre arbre, sauf au superadministrateur", async () => {
    const mine = await treeWithPhoto(moderator.id);
    expect(await getReviewDetails(asModerator(), mine.id, "fr")).toMatchObject({ own: true, can: { approve: false } });

    const theirs = await treeWithPhoto(superadmin.id);
    expect(await getReviewDetails(asSuperadmin(), theirs.id, "fr")).toMatchObject({ own: true, can: { approve: true } });
  });

  it("ne propose pas d'approuver une déclaration sans photo", async () => {
    const id = await insertPlantation(planter.id);
    expect(await getReviewDetails(asModerator(), id, "fr")).toMatchObject({ photo: null, can: { approve: false } });
  });

  it.each([
    ["un identifiant inconnu", randomUUID()],
    ["une adresse qui n'est pas un identifiant", "mon-arbre"],
  ])("ne rend rien pour %s", async (_name, id) => {
    expect(await getReviewDetails(asModerator(), id, "fr")).toBeNull();
  });
});

describe("tableau de bord", () => {
  it("donne les compteurs de la base", async () => {
    const overview = await getAdminOverview(asModerator());
    const [actual] = await sql<{ pending: number; approved: number; rejected: number; flagged: number; users: number; countries: number }>(
      `select count(*) filter (where status = 'pending')::int as pending,
              count(*) filter (where status = 'approved')::int as approved,
              count(*) filter (where status = 'rejected')::int as rejected,
              count(*) filter (where status = 'flagged')::int as flagged,
              (select count(*)::int from public.profiles) as users,
              count(distinct country_code) filter (where status = 'approved')::int as countries
         from public.plantations`,
    );

    const { users, countries, ...trees } = actual!;
    expect(overview).toMatchObject({ trees, users, countries });
  });

  it("montre à la modération les décisions sur les arbres, pas les gestes sur les comptes", async () => {
    const target = await person();
    const tree = await treeWithPhoto(planter.id);
    expect((await decide(incoming, moderator, tree.id, { action: "approve" })).status).toBe(200);
    await suspendAccount(asAdmin(), { id: target.id, reason: "Essai." }, new Headers());

    const seenByModerator = (await getAdminOverview(asModerator())).latest.map((entry) => entry.kind);
    expect(seenByModerator).toContain("plantation_approve");
    expect(seenByModerator.filter((kind) => !kind.startsWith("plantation_"))).toEqual([]);

    const seenByAdmin = (await getAdminOverview(asAdmin())).latest;
    expect(seenByAdmin[0]).toMatchObject({ kind: "account_suspend", actor: "Awa Diatta" });
  });
});

describe("comptes", () => {
  const unique = `Zq${randomUUID().replace(/[^a-f]/g, "")}x`;
  let found: Person;

  beforeAll(async () => {
    found = await person();
    await sql("update public.profiles set first_name = $2, last_name = 'Sambou', country_code = 'SN' where id = $1", [found.id, unique]);
  });

  it("se cherchent par prénom et nom, sans tenir compte des majuscules", async () => {
    const page = await listAccounts(asAdmin(), { q: `${unique.toLowerCase()} sambou` }, "fr");
    expect(page.items).toEqual([
      { id: found.id, name: `${unique} Sambou`, country: "Sénégal", status: "active", approvedTrees: 0, memberSince: expect.any(String) },
    ]);
  });

  it("se cherchent par adresse exacte", async () => {
    const page = await listAccounts(asAdmin(), { q: found.email.toUpperCase() }, "fr");
    expect(page.items.map((item) => item.id)).toEqual([found.id]);
  });

  it.each([
    ["une adresse inconnue", `${randomUUID()}@plantelemonde.test`],
    ["une recherche faite de ponctuation", "%_*,()"],
    ["un nom que personne ne porte", `Personne${unique}`],
  ])("ne rendent rien pour %s", async (_name, q) => {
    expect((await listAccounts(asAdmin(), { q }, "fr")).items).toEqual([]);
  });

  it("la liste ne contient aucune adresse e-mail", async () => {
    const page = await listAccounts(asAdmin(), {}, "fr");
    expect(JSON.stringify(page)).not.toContain("@");
  });

  it("se lisent page par page", async () => {
    const first = await listAccounts(asAdmin(), {}, "fr", 2);
    const second = await listAccounts(asAdmin(), { suite: first.nextCursor! }, "fr", 2);
    const ids = [...first.items, ...second.items].map((item) => item.id);
    expect(new Set(ids).size).toBe(4);
  });

  it("la fiche donne l'adresse, les rôles et ce que la personne qui regarde peut changer", async () => {
    expect(await getAccountDetails(asAdmin(), found.id, "fr")).toMatchObject({
      email: found.email,
      roles: ["user"],
      self: false,
      canChangeStatus: true,
      manageableRoles: ["moderator"],
    });
    expect(await getAccountDetails(asSuperadmin(), found.id, "fr")).toMatchObject({
      manageableRoles: ["moderator", "admin", "superadmin"],
    });
  });

  it("la fiche d'un superadministrateur ne laisse rien changer à un administrateur", async () => {
    expect(await getAccountDetails(asAdmin(), superadmin.id, "fr")).toMatchObject({
      canChangeStatus: false,
      manageableRoles: [],
    });
  });

  it.each([
    ["un identifiant inconnu", randomUUID()],
    ["une adresse qui n'est pas un identifiant", "quelqu-un"],
  ])("aucune fiche pour %s", async (_name, id) => {
    expect(await getAccountDetails(asAdmin(), id, "fr")).toBeNull();
  });

  it("sont fermés à la modération, sans compter sur la page", async () => {
    await expect(listAccounts(asModerator(), {}, "fr")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(getAccountDetails(asModerator(), found.id, "fr")).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
