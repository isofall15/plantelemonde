/**
 * Ce que l'espace personnel lit et écrit, contre le vrai Supabase local : chacun ne voit que ses
 * arbres et ses notifications, et les compteurs affichés sont ceux de la base.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";

import { markAllNotificationsReadAction, markNotificationReadAction } from "@/services/dashboard/actions";
import { listModerationNotifications } from "@/services/dashboard/notifications";
import { getOverview } from "@/services/dashboard/overview";
import {
  getPlantationDetails,
  getRevisablePlantation,
  listPlantationSummaries,
} from "@/services/dashboard/plantations";

import {
  cleanup,
  closePool,
  createActor,
  daysFromToday,
  insertPlantation,
  sql,
  treeTypeId,
  type Actor,
  type AppRole,
  type PlantationStatus,
} from "../db/helpers/db";
import { sessionOf } from "../db/helpers/session";

const jar = vi.hoisted(() => new Map<string, string>());
const incoming = vi.hoisted(() => ({ origin: "http://localhost:3000" }));

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ origin: incoming.origin, host: "localhost:3000" }),
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => {
      if (value) jar.set(name, value);
      else jar.delete(name);
    },
    delete: (name: string) => {
      jar.delete(name);
    },
  }),
}));

const config = inject("supabase");

async function as(actor: Actor | null): Promise<void> {
  jar.clear();
  incoming.origin = "http://localhost:3000";
  if (!actor) return;
  for (const { name, value } of await sessionOf(actor)) jar.set(name, value);
}

/** Déclare un arbre à une date donnée : l'ordre de la liste est celui des déclarations. */
async function tree(owner: Actor, status: PlantationStatus, minutesAgo: number, changes: Record<string, unknown> = {}) {
  const id = await insertPlantation(owner.id, { status });
  const columns = { ...changes, declared_at: new Date(Date.now() - minutesAgo * 60_000).toISOString() };
  const names = Object.keys(columns);
  await sql(
    `update public.plantations set ${names.map((name, index) => `${name} = $${index + 2}`).join(", ")} where id = $1`,
    [id, ...Object.values(columns)],
  );
  return id;
}

async function notify(owner: Actor, type: string, plantationId: string, minutesAgo: number) {
  const rows = await sql<{ id: string }>(
    `insert into public.notifications (user_id, type, payload, created_at)
     values ($1, $2, $3, now() - make_interval(mins => $4)) returning id`,
    [owner.id, type, { plantation_id: plantationId }, minutesAgo],
  );
  return rows[0]!.id;
}

async function isRead(id: string): Promise<boolean> {
  const rows = await sql<{ is_read: boolean }>("select is_read from public.notifications where id = $1", [id]);
  return rows[0]!.is_read;
}

let awa: Actor;
let ousmane: Actor;
let nouveau: Actor;
let moderator: Actor;

const actor = async (roles: AppRole[] = []) => createActor(roles);

beforeAll(async () => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", config.apiUrl);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", config.anonKey);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", config.serviceRoleKey);
  vi.stubEnv("IP_HASH_SALT", `sel-${randomUUID()}`);

  [awa, ousmane, nouveau, moderator] = await Promise.all([actor(), actor(), actor(), actor(["moderator"])]);
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await cleanup();
  await sql("select public.rebuild_stats()");
  await closePool();
});

describe("mes arbres", () => {
  let approved: string;
  let pending: string;
  let rejected: string;
  let toFix: string;
  let theirs: string;

  beforeAll(async () => {
    approved = await tree(awa, "approved", 40, { city: "Kafountine", message: "Devant l’école" });
    rejected = await tree(awa, "rejected", 30, { moderation_note: "On ne voit pas l’arbre" });
    toFix = await tree(awa, "rejected", 20, {
      moderation_note: "Le pays ne semble pas le bon",
      correction_requested_at: new Date().toISOString(),
      city: "Diannah",
      message: "Derrière la maison",
    });
    pending = await tree(awa, "pending", 10);
    theirs = await tree(ousmane, "pending", 5);
    await as(awa);
  });

  it("sont listés du plus récent au plus ancien, sans ceux des autres", async () => {
    const page = await listPlantationSummaries(awa.id, {}, "fr");
    expect(page.items.map((item) => item.id)).toEqual([pending, toFix, rejected, approved]);
    expect(page.nextCursor).toBeNull();
  });

  it("portent les noms de l'arbre et du pays dans la langue demandée", async () => {
    const [french] = (await listPlantationSummaries(awa.id, {}, "fr")).items;
    const [english] = (await listPlantationSummaries(awa.id, {}, "en")).items;

    expect(french).toMatchObject({ tree: "Manguier", country: "Sénégal", status: "pending", photo: null });
    expect(english).toMatchObject({ tree: expect.stringMatching(/mango/i), country: "Senegal" });
  });

  it("écrivent « à corriger » quand un refus demande une correction", async () => {
    const page = await listPlantationSummaries(awa.id, {}, "fr");
    expect(page.items.map((item) => item.status)).toEqual(["pending", "correction", "rejected", "approved"]);
  });

  it("se filtrent par état", async () => {
    const page = await listPlantationSummaries(awa.id, { statut: "rejected" }, "fr");
    expect(page.items.map((item) => item.id)).toEqual([toFix, rejected]);
  });

  it("se lisent page par page, sans trou ni doublon", async () => {
    const first = await listPlantationSummaries(awa.id, {}, "fr", 3);
    expect(first.items.map((item) => item.id)).toEqual([pending, toFix, rejected]);
    expect(first.nextCursor).not.toBeNull();

    const second = await listPlantationSummaries(awa.id, { suite: first.nextCursor! }, "fr", 3);
    expect(second.items.map((item) => item.id)).toEqual([approved]);
    expect(second.nextCursor).toBeNull();
  });

  it("reviennent à la première page quand l'adresse porte un curseur illisible", async () => {
    const page = await listPlantationSummaries(awa.id, { statut: "approved", suite: "n’importe-quoi" }, "fr");
    expect(page.items.map((item) => item.id)).toEqual([approved]);
  });

  it("d'un autre ne se lisent pas, même en donnant son identifiant", async () => {
    expect((await listPlantationSummaries(ousmane.id, {}, "fr")).items).toEqual([]);
  });

  describe("la fiche d'un arbre", () => {
    it("montre le motif d'un refus, avec de quoi le corriger ou le supprimer", async () => {
      expect(await getPlantationDetails(awa.id, rejected, "fr")).toMatchObject({
        status: "rejected",
        moderationNote: "On ne voit pas l’arbre",
        canRevise: true,
        canDelete: true,
      });
    });

    it("laisse supprimer un arbre en attente, sans proposer de le corriger", async () => {
      expect(await getPlantationDetails(awa.id, pending, "fr")).toMatchObject({ canRevise: false, canDelete: true });
    });

    it("ne laisse ni corriger ni supprimer un arbre approuvé", async () => {
      expect(await getPlantationDetails(awa.id, approved, "fr")).toMatchObject({
        status: "approved",
        city: "Kafountine",
        message: "Devant l’école",
        moderationNote: null,
        canRevise: false,
        canDelete: false,
      });
    });

    it.each([
      ["l'arbre de quelqu'un d'autre", () => theirs],
      ["un identifiant qui n'existe pas", () => randomUUID()],
      ["une adresse qui n'est pas un identifiant", () => "mon-arbre"],
    ])("répond « introuvable » pour %s", async (_label, id) => {
      expect(await getPlantationDetails(awa.id, id(), "fr")).toBeNull();
    });

    it("reste fermée à un modérateur, qui a son propre écran", async () => {
      await as(moderator);
      expect(await getPlantationDetails(moderator.id, pending, "fr")).toBeNull();
      await as(awa);
    });
  });

  describe("ouvrir un arbre à corriger", () => {
    it("remplit l'assistant avec ce qui avait été déclaré", async () => {
      expect(await getRevisablePlantation(awa.id, toFix, "fr")).toEqual({
        state: "open",
        note: "Le pays ne semble pas le bon",
        photo: null,
        fields: {
          latitude: "12,923456",
          longitude: "-16,743219",
          locationSource: "gps",
          accuracy: null,
          treeTypeId: await treeTypeId("mango"),
          treeName: "Manguier",
          treeIsOther: false,
          otherTreeLabel: "",
          countryCode: "SN",
          countryName: "Sénégal",
          continentName: "Afrique",
          city: "Diannah",
          plantedOn: daysFromToday(-1),
          message: "Derrière la maison",
        },
      });
    });

    it.each([
      ["un arbre en attente", () => pending, "locked"],
      ["un arbre approuvé", () => approved, "locked"],
      ["l'arbre de quelqu'un d'autre", () => theirs, "missing"],
    ])("%s : %s", async (_label, id, state) => {
      expect(await getRevisablePlantation(awa.id, id(), "fr")).toEqual({ state });
    });

    it("un arbre signalé sans demande de correction attend la modération", async () => {
      const flagged = await tree(ousmane, "flagged", 1);
      await as(ousmane);
      expect(await getRevisablePlantation(ousmane.id, flagged, "fr")).toEqual({ state: "locked" });

      await sql("update public.plantations set correction_requested_at = now() where id = $1", [flagged]);
      expect(await getRevisablePlantation(ousmane.id, flagged, "fr")).toMatchObject({ state: "open" });
    });
  });
});

describe("la vue d'ensemble", () => {
  const counter = async (id: string) =>
    (await sql<{ n: number }>("select approved_trees_count as n from public.profiles where id = $1", [id]))[0]!.n;

  it("d'une personne qui vient de s'inscrire : des zéros et rien à lire", async () => {
    await as(nouveau);
    expect(await getOverview(nouveau.id, "fr")).toEqual({
      firstName: "Awa",
      counts: { pending: 0, approved: 0, rejected: 0, flagged: 0 },
      latest: [],
      notifications: { items: [], unread: 0 },
    });
  });

  it("compte chaque état, et ne montre que les trois derniers arbres", async () => {
    const owner = await actor();
    const ids = [];
    for (const [minutes, status] of [
      [50, "approved"],
      [40, "approved"],
      [30, "rejected"],
      [20, "flagged"],
      [10, "pending"],
    ] as const) {
      ids.push(await tree(owner, status, minutes));
    }
    await as(owner);

    const overview = await getOverview(owner.id, "fr");
    expect(overview.counts).toEqual({ pending: 1, approved: 2, rejected: 1, flagged: 1 });
    expect(overview.latest.map((item) => item.id)).toEqual(ids.slice(2).reverse());
  });

  it("le nombre d'arbres approuvés reste celui du compteur du profil, quoi qu'il arrive", async () => {
    const owner = await actor();
    await as(owner);
    const first = await tree(owner, "pending", 30);
    const second = await tree(owner, "pending", 20);
    const third = await tree(owner, "pending", 10);

    const steps: [string, string, number][] = [
      ["update public.plantations set status = 'approved' where id = $1", first, 1],
      ["update public.plantations set status = 'approved' where id = $1", second, 2],
      ["update public.plantations set status = 'rejected' where id = $1", third, 2],
      ["update public.plantations set status = 'flagged' where id = $1", first, 1],
      ["update public.plantations set status = 'approved' where id = $1", first, 2],
      ["delete from public.plantations where id = $1", second, 1],
    ];
    for (const [statement, id, expected] of steps) {
      await sql(statement, [id]);
      expect((await getOverview(owner.id, "fr")).counts.approved).toBe(expected);
      expect(await counter(owner.id)).toBe(expected);
    }
  });

  it("d'un modérateur ne compte que ses propres arbres", async () => {
    await as(moderator);
    expect((await getOverview(moderator.id, "fr")).counts).toEqual({ pending: 0, approved: 0, rejected: 0, flagged: 0 });
  });
});

describe("les notifications de modération", () => {
  let owner: Actor;
  let neighbour: Actor;
  let kept: string;
  let approvedNote: string;
  let rejectedNote: string;
  let orphanNote: string;
  let theirNote: string;

  beforeAll(async () => {
    [owner, neighbour] = await Promise.all([actor(), actor()]);
    kept = await tree(owner, "approved", 60);
    approvedNote = await notify(owner, "plantation.approved", kept, 30);
    rejectedNote = await notify(owner, "plantation.rejected", kept, 20);
    orphanNote = await notify(owner, "plantation.correction_requested", randomUUID(), 10);
    await notify(owner, "message.received", kept, 5);
    theirNote = await notify(neighbour, "plantation.approved", await tree(neighbour, "approved", 60), 15);
    await as(owner);
  });

  it("sont celles de la personne, de la plus récente à la plus ancienne, et d'aucun autre type", async () => {
    const summary = await listModerationNotifications(owner.id);
    expect(summary.items.map(({ id, kind, read }) => ({ id, kind, read }))).toEqual([
      { id: orphanNote, kind: "correction", read: false },
      { id: rejectedNote, kind: "rejected", read: false },
      { id: approvedNote, kind: "approved", read: false },
    ]);
    expect(summary.unread).toBe(3);
  });

  it("mènent à l'arbre tant qu'il existe", async () => {
    const summary = await listModerationNotifications(owner.id);
    expect(summary.items.map((item) => item.plantationId)).toEqual([null, kept, kept]);
  });

  it("celles d'un autre ne se lisent pas, même en donnant son identifiant", async () => {
    expect(await listModerationNotifications(neighbour.id)).toEqual({ items: [], unread: 0 });
  });

  it("se marquent lues une par une", async () => {
    expect(await markNotificationReadAction({ id: rejectedNote })).toEqual({ ok: true, data: null });

    expect(await isRead(rejectedNote)).toBe(true);
    expect((await listModerationNotifications(owner.id)).unread).toBe(2);
  });

  it("marquer celle d'un autre ne change rien", async () => {
    expect(await markNotificationReadAction({ id: theirNote })).toEqual({ ok: true, data: null });
    expect(await isRead(theirNote)).toBe(false);
  });

  it("refusent un identifiant qui n'en est pas un", async () => {
    expect(await markNotificationReadAction({ id: "tout" })).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
  });

  it("se marquent toutes lues, sans toucher à celles des autres", async () => {
    expect(await markAllNotificationsReadAction({})).toEqual({ ok: true, data: null });

    expect((await listModerationNotifications(owner.id)).unread).toBe(0);
    expect(await isRead(theirNote)).toBe(false);
  });

  it.each([
    ["marquer une notification", () => markNotificationReadAction({ id: theirNote })],
    ["les marquer toutes", () => markAllNotificationsReadAction({})],
  ])("sans session, %s est refusé", async (_label, call) => {
    await as(null);
    expect(await call()).toMatchObject({ ok: false, error: { code: "UNAUTHENTICATED" } });
  });

  it("depuis un autre site, c'est refusé", async () => {
    await as(neighbour);
    incoming.origin = "https://ailleurs.example";

    expect(await markNotificationReadAction({ id: theirNote })).toMatchObject({ ok: false, error: { code: "INVALID_ORIGIN" } });
    expect(await isRead(theirNote)).toBe(false);
  });
});
