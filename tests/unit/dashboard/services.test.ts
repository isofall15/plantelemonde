// @vitest-environment node
// Services de l'espace personnel avec une base et un stockage simulés. Le chemin réel est couvert
// par tests/integration/dashboard et tests/integration/profile ; ici, surtout les refus et les pannes.
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CurrentUser } from "@/lib/auth/current-user";
import { AppError } from "@/lib/security/errors";
import { markAllNotificationsReadAction, markNotificationReadAction } from "@/services/dashboard/actions";
import {
  listModerationNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/services/dashboard/notifications";
import { getOverview } from "@/services/dashboard/overview";
import {
  getPlantationDetails,
  getRevisablePlantation,
  listPlantationSummaries,
} from "@/services/dashboard/plantations";
import { deleteOwnAccount } from "@/services/profile/account";
import { deleteAccountAction, updateProfileAction } from "@/services/profile/actions";
import { avatarUrl, removeAvatar, saveAvatar } from "@/services/profile/avatar";
import { removeFolder } from "@/services/profile/folders";
import { getOwnProfile, rememberLocale, updateOwnProfile } from "@/services/profile/profile";

type Result = { data?: unknown; error?: unknown; count?: number | null };
type Call = { table: string; steps: [string, unknown[]][] };

const db = vi.hoisted(() => ({
  queued: new Map<string, { data?: unknown; error?: unknown; count?: number | null }[]>(),
  calls: [] as { table: string; steps: [string, unknown[]][] }[],
  rpc: vi.fn(),
  upload: vi.fn(),
  copy: vi.fn(),
  remove: vi.fn(),
  list: vi.fn(),
}));
const mocks = vi.hoisted(() => ({
  processAvatar: vi.fn(),
  recordAudit: vi.fn(),
  revalidateTag: vi.fn(),
  setCookie: vi.fn(),
  listOwn: vi.fn(),
  getOwn: vi.fn(),
  removeFiles: vi.fn(),
  limit: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
  closeSession: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
}));

/** Une requête PostgREST factice : toute méthode s'enchaîne, l'attendre rend la réponse prévue. */
function from(table: string) {
  const result = db.queued.get(table)?.shift();
  if (!result) throw new Error(`requête inattendue sur ${table}`);
  const call: Call = { table, steps: [] };
  db.calls.push(call);
  const builder: object = new Proxy(
    {},
    {
      get(_target, property) {
        if (property === "then") {
          return (resolve: (value: Result) => unknown) => resolve({ data: null, error: null, count: null, ...result });
        }
        return (...args: unknown[]) => {
          call.steps.push([String(property), args]);
          return builder;
        };
      },
    },
  );
  return builder;
}

const storage = {
  from: (bucket: string) => ({
    upload: (...args: unknown[]) => db.upload(bucket, ...args),
    copy: (...args: unknown[]) => db.copy(bucket, ...args),
    remove: (paths: string[]) => db.remove(bucket, paths),
    list: (...args: unknown[]) => db.list(bucket, ...args),
    getPublicUrl: (path: string) => ({ data: { publicUrl: `https://stockage.test/${bucket}/${path}` } }),
  }),
};

vi.mock("@/lib/supabase/server", () => ({ createServerSupabase: async () => ({ from, storage }) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabase: () => ({ from, storage, rpc: db.rpc }) }));
vi.mock("@/lib/supabase/public", () => ({ createPublicSupabase: () => ({ from, storage }) }));
vi.mock("@/lib/images/process", () => ({ processAvatar: mocks.processAvatar }));
vi.mock("@/lib/security/audit", () => ({ recordAudit: mocks.recordAudit }));
vi.mock("@/lib/security/logger", () => ({ logger: { warn: mocks.warn, error: mocks.error, info: vi.fn() } }));
// L'enveloppe (session, débit, validation) a ses propres tests : ici, ce que fait chaque action.
vi.mock("@/lib/security/action-handler", () => ({
  withAction: (_options: unknown, handler: (context: unknown) => unknown) => handler,
}));
vi.mock("next/cache", () => ({ revalidateTag: mocks.revalidateTag }));
vi.mock("next/headers", () => ({ cookies: async () => ({ set: mocks.setCookie }) }));
vi.mock("@/services/plantations/list", () => ({ listOwnPlantations: mocks.listOwn }));
vi.mock("@/services/plantations/get", () => ({ getOwnPlantation: mocks.getOwn }));
vi.mock("@/services/plantations/photos", () => ({
  PENDING_BUCKET: "plantation-pending",
  PUBLIC_BUCKET: "plantation-public",
  pathsOf: (photo: { storage_path: string; thumbnail_path: string; medium_path: string }) => [
    ...new Set([photo.storage_path, photo.thumbnail_path, photo.medium_path]),
  ],
  removeFiles: mocks.removeFiles,
}));
vi.mock("@/services/auth/limits", () => ({ enforceEmailLimit: mocks.limit }));
vi.mock("@/services/auth/clients", () => ({
  privilegedAuth: () => ({ signInWithPassword: mocks.signIn, signOut: mocks.signOut }),
  authFailure: (error: unknown) => new AppError("SERVICE_UNAVAILABLE", { cause: error }),
}));
vi.mock("@/services/auth/session", () => ({ closeBrowserSession: mocks.closeSession }));

/** Prévoit la réponse des prochaines requêtes sur cette table, dans l'ordre. */
function answer(table: string, ...results: Result[]) {
  db.queued.set(table, [...(db.queued.get(table) ?? []), ...results]);
}

const stepsOn = (table: string) => db.calls.filter((call) => call.table === table).map((call) => call.steps);
const invoke = (action: unknown, context: unknown) => (action as (value: unknown) => Promise<unknown>)(context);

const boom = { code: "", message: "connexion coupée" };
const unavailable = { code: "SERVICE_UNAVAILABLE" };

const userId = "9f1c6c9e-2b1a-4d55-8f4e-0a2b7c3d4e5f";
const id = "3f2b8a52-6c1d-4f0a-9c3e-2b7a1d9e5f10";
const otherId = "5b0e7a0e-3f55-4a7e-9a52-6d2a2d3a1b11";

const row = {
  id,
  status: "rejected",
  correction_requested_at: "2026-12-16T10:00:00Z",
  moderation_note: "Reprenez la photo",
  tree_type_id: 3,
  other_tree_label: null,
  country_code: "SN",
  city: "Kafountine",
  latitude: 12.9234,
  longitude: -16.7432,
  location_source: "gps",
  accuracy_m: 8,
  planted_on: "2026-12-10",
  message: "Devant l’école",
  photo: { thumbnail_url: "https://signe/480", medium_url: "https://signe/960", width: 960, height: 720 },
};

function answerNames() {
  answer("tree_types", { data: [{ id: 3, names: { fr: "Manguier", en: "Mango" }, is_other: false }] });
  answer("countries", { data: [{ code: "SN", continent_code: "AF", names: { fr: "Sénégal", en: "Senegal" } }] });
  answer("continents", { data: [{ code: "AF", names: { fr: "Afrique", en: "Africa" } }] });
}

function answerNoNames() {
  for (const table of ["tree_types", "countries", "continents"]) answer(table, { data: [] });
}

beforeEach(() => {
  vi.clearAllMocks();
  db.queued.clear();
  db.calls.length = 0;
  db.rpc.mockReset().mockResolvedValue({ error: null });
  db.upload.mockReset().mockResolvedValue({ error: null });
  db.copy.mockReset().mockResolvedValue({ error: null });
  db.remove.mockReset().mockResolvedValue({ error: null });
  db.list.mockReset().mockResolvedValue({ data: [], error: null });
  mocks.listOwn.mockReset().mockResolvedValue({ items: [], next_cursor: null });
  mocks.getOwn.mockReset().mockResolvedValue(row);
  mocks.signIn.mockReset().mockResolvedValue({ data: { user: { id: userId } }, error: null });
  mocks.signOut.mockReset().mockResolvedValue({ error: null });
  mocks.processAvatar.mockReset().mockResolvedValue(Buffer.from("webp"));
});

describe("nouvelles de la modération", () => {
  const note = (suffix: string, type: string, payload: unknown, read = false) => ({
    id: `note-${suffix}`,
    type,
    payload,
    is_read: read,
    created_at: "2026-12-17T08:00:00Z",
  });

  it("ne mène à un arbre que s'il existe encore", async () => {
    answer(
      "notifications",
      {
        data: [
          note("1", "plantation.approved", { plantation_id: id }, true),
          note("2", "plantation.rejected", { plantation_id: otherId }),
          note("3", "plantation.correction_requested", { illisible: true }),
        ],
      },
      { count: 2 },
    );
    answer("plantations", { data: [{ id }] });

    expect(await listModerationNotifications(userId)).toEqual({
      unread: 2,
      items: [
        { id: "note-1", kind: "approved", read: true, createdAt: "2026-12-17T08:00:00Z", plantationId: id },
        { id: "note-2", kind: "rejected", read: false, createdAt: "2026-12-17T08:00:00Z", plantationId: null },
        { id: "note-3", kind: "correction", read: false, createdAt: "2026-12-17T08:00:00Z", plantationId: null },
      ],
    });
  });

  it("aucune nouvelle : aucun arbre n'est cherché", async () => {
    answer("notifications", { data: [] }, {});

    expect(await listModerationNotifications(userId)).toEqual({ unread: 0, items: [] });
    expect(stepsOn("plantations")).toEqual([]);
  });

  it.each([
    ["la liste", () => answer("notifications", { error: boom }, { count: 0 })],
    ["le compte des non lues", () => answer("notifications", { data: [] }, { error: boom })],
    [
      "les arbres concernés",
      () => {
        answer("notifications", { data: [note("1", "plantation.approved", { plantation_id: id })] }, { count: 1 });
        answer("plantations", { error: boom });
      },
    ],
  ])("une panne sur %s remonte", async (_name, prepare) => {
    prepare();

    await expect(listModerationNotifications(userId)).rejects.toMatchObject(unavailable);
  });

  it("marquer une nouvelle comme lue reste borné à la personne", async () => {
    answer("notifications", {});

    await markNotificationRead(userId, id);

    expect(stepsOn("notifications")[0]).toEqual([
      ["update", [{ is_read: true }]],
      ["eq", ["id", id]],
      ["eq", ["user_id", userId]],
    ]);
  });

  it("tout marquer comme lu reste borné à la personne", async () => {
    answer("notifications", {});

    await markAllNotificationsRead(userId);

    expect(stepsOn("notifications")[0]).toContainEqual(["eq", ["user_id", userId]]);
  });

  it.each([
    ["une nouvelle", () => markNotificationRead(userId, id)],
    ["toutes les nouvelles", () => markAllNotificationsRead(userId)],
  ])("une panne en marquant %s remonte", async (_name, mark) => {
    answer("notifications", { error: boom });

    await expect(mark()).rejects.toMatchObject(unavailable);
  });

  it("les actions agissent pour la personne connectée", async () => {
    answer("notifications", {}, {});

    await invoke(markNotificationReadAction, { user: { id: userId }, input: { id } });
    await invoke(markAllNotificationsReadAction, { user: { id: userId }, input: {} });

    expect(stepsOn("notifications")).toHaveLength(2);
    for (const steps of stepsOn("notifications")) expect(steps).toContainEqual(["eq", ["user_id", userId]]);
  });
});

describe("arbres de l'espace personnel", () => {
  it("une page d'arbres, avec les noms dans la langue de la page", async () => {
    mocks.listOwn.mockResolvedValue({ items: [row], next_cursor: "après" });
    answerNames();

    expect(await listPlantationSummaries(userId, {}, "en")).toEqual({
      nextCursor: "après",
      items: [
        {
          id,
          status: "correction",
          tree: "Mango",
          country: "Senegal",
          city: "Kafountine",
          plantedOn: "2026-12-10",
          photo: { thumbnailUrl: "https://signe/480", mediumUrl: "https://signe/960", width: 960, height: 720 },
        },
      ],
    });
  });

  it("le filtre, le curseur et la taille de page sont transmis", async () => {
    await listPlantationSummaries(userId, { statut: "approved", suite: "curseur" }, "fr", 3);

    expect(mocks.listOwn).toHaveBeenCalledWith(userId, { status: "approved", cursor: "curseur" }, 3);
  });

  it("aucun arbre : aucun nom n'est demandé", async () => {
    await listPlantationSummaries(userId, {}, "fr");

    expect(db.calls).toEqual([]);
  });

  it("un arbre dont l'espèce et le pays ne se lisent plus s'affiche quand même", async () => {
    mocks.listOwn.mockResolvedValue({ items: [{ ...row, photo: null }], next_cursor: null });
    answerNoNames();

    expect((await listPlantationSummaries(userId, {}, "fr")).items[0]).toMatchObject({ tree: "", country: "SN", photo: null });
  });

  it("un curseur illisible rend la première page", async () => {
    mocks.listOwn
      .mockRejectedValueOnce(new AppError("VALIDATION_FAILED"))
      .mockResolvedValueOnce({ items: [], next_cursor: null });

    await listPlantationSummaries(userId, { suite: "n'importe quoi" }, "fr");

    expect(mocks.listOwn).toHaveBeenLastCalledWith(userId, {}, undefined);
  });

  it.each([
    ["un refus sans curseur", {}, new AppError("VALIDATION_FAILED")],
    ["une panne avec curseur", { suite: "curseur" }, new AppError("SERVICE_UNAVAILABLE")],
  ])("%s remonte", async (_name, search, failure) => {
    mocks.listOwn.mockRejectedValue(failure);

    await expect(listPlantationSummaries(userId, search, "fr")).rejects.toBe(failure);
  });

  it.each(["tree_types", "countries", "continents"])("une panne sur « %s » remonte", async (broken) => {
    mocks.listOwn.mockResolvedValue({ items: [row], next_cursor: null });
    for (const table of ["tree_types", "countries", "continents"]) {
      answer(table, table === broken ? { error: boom } : { data: [] });
    }

    await expect(listPlantationSummaries(userId, {}, "fr")).rejects.toMatchObject(unavailable);
  });
});

describe("fiche d'un arbre", () => {
  it("le détail porte le motif et ce qu'il est permis de faire", async () => {
    answerNames();

    expect(await getPlantationDetails(userId, id, "fr")).toMatchObject({
      id,
      tree: "Manguier",
      message: "Devant l’école",
      moderationNote: "Reprenez la photo",
      canRevise: true,
      canDelete: true,
    });
  });

  it("un arbre approuvé ne montre plus de motif", async () => {
    mocks.getOwn.mockResolvedValue({ ...row, status: "approved" });
    answerNames();

    expect(await getPlantationDetails(userId, id, "fr")).toMatchObject({
      moderationNote: null,
      canRevise: false,
      canDelete: false,
    });
  });

  it("un identifiant qui n'en est pas un : rien, sans interroger la base", async () => {
    expect(await getPlantationDetails(userId, "../autre", "fr")).toBeNull();
    expect(mocks.getOwn).not.toHaveBeenCalled();
  });

  it("l'arbre d'une autre personne : rien", async () => {
    mocks.getOwn.mockRejectedValue(new AppError("NOT_FOUND"));

    expect(await getPlantationDetails(userId, otherId, "fr")).toBeNull();
    expect(await getRevisablePlantation(userId, otherId, "fr")).toEqual({ state: "missing" });
  });

  it("une panne ne se déguise pas en arbre introuvable", async () => {
    mocks.getOwn.mockRejectedValue(new AppError("SERVICE_UNAVAILABLE"));

    await expect(getPlantationDetails(userId, id, "fr")).rejects.toMatchObject(unavailable);
  });
});

describe("arbre à corriger", () => {
  it("l'assistant reçoit ce qui a été déclaré", async () => {
    answerNames();

    expect(await getRevisablePlantation(userId, id, "fr")).toEqual({
      state: "open",
      note: "Reprenez la photo",
      photo: { url: "https://signe/960", width: 960, height: 720 },
      fields: {
        latitude: "12,9234",
        longitude: "-16,7432",
        locationSource: "gps",
        accuracy: 8,
        treeTypeId: 3,
        treeName: "Manguier",
        treeIsOther: false,
        otherTreeLabel: "",
        countryCode: "SN",
        countryName: "Sénégal",
        continentName: "Afrique",
        city: "Kafountine",
        plantedOn: "2026-12-10",
        message: "Devant l’école",
      },
    });
  });

  it("sans ville, sans message, sans photo et sans noms lisibles : des champs vides", async () => {
    mocks.getOwn.mockResolvedValue({ ...row, city: null, message: null, photo: null, other_tree_label: "Ditakh" });
    answerNoNames();

    expect(await getRevisablePlantation(userId, id, "fr")).toMatchObject({
      state: "open",
      photo: null,
      fields: { treeName: "", otherTreeLabel: "Ditakh", countryName: "SN", continentName: "", city: "", message: "" },
    });
  });

  it.each(["pending", "approved"])("un arbre « %s » est verrouillé", async (status) => {
    mocks.getOwn.mockResolvedValue({ ...row, status, correction_requested_at: null });

    expect(await getRevisablePlantation(userId, id, "fr")).toEqual({ state: "locked" });
  });
});

describe("vue d'ensemble", () => {
  function answerCounts(failing?: number) {
    answer("plantations", ...[4, 2, 1, null].map((count, index) => (index === failing ? { error: boom } : { count })));
  }

  it("rassemble le prénom, les compteurs, les derniers arbres et les nouvelles", async () => {
    answer("profiles", { data: { first_name: "Awa" } });
    answerCounts();
    answer("notifications", { data: [] }, { count: 0 });

    const overview = await getOverview(userId, "fr");

    expect(overview.firstName).toBe("Awa");
    expect(Object.values(overview.counts).sort()).toEqual([0, 1, 2, 4]);
    expect(overview.latest).toEqual([]);
    expect(overview.notifications).toEqual({ items: [], unread: 0 });
    for (const steps of stepsOn("plantations")) expect(steps).toContainEqual(["eq", ["user_id", userId]]);
  });

  it("sans profil lisible, pas de prénom", async () => {
    answer("profiles", { data: null });
    answerCounts();
    answer("notifications", { data: [] }, { count: 0 });

    expect((await getOverview(userId, "fr")).firstName).toBeNull();
  });

  it("une panne sur le prénom remonte", async () => {
    answer("profiles", { error: boom });
    answerCounts();
    answer("notifications", { data: [] }, { count: 0 });

    await expect(getOverview(userId, "fr")).rejects.toMatchObject(unavailable);
  });

  it("une panne sur un compteur remonte : pas de zéro inventé", async () => {
    answer("profiles", { data: { first_name: "Awa" } });
    answerCounts(1);
    answer("notifications", { data: [] }, { count: 0 });

    await expect(getOverview(userId, "fr")).rejects.toMatchObject(unavailable);
  });
});

describe("dossier de stockage", () => {
  const file = (name: string) => ({ id: name, name });
  const folder = (name: string) => ({ id: null, name });

  it("efface les fichiers et ceux des sous-dossiers, sauf celui à garder", async () => {
    db.list
      .mockResolvedValueOnce({ data: [file("a.webp"), file("garde.webp"), folder("sous")], error: null })
      .mockResolvedValueOnce({ data: [file("b.webp")], error: null });

    await removeFolder("avatars", userId, `${userId}/garde.webp`);

    expect(db.remove).toHaveBeenCalledWith("avatars", [`${userId}/a.webp`, `${userId}/sous/b.webp`]);
  });

  it("lit toutes les pages avant de supprimer", async () => {
    const full = Array.from({ length: 100 }, (_, index) => file(`${index}.webp`));
    db.list
      .mockResolvedValueOnce({ data: full, error: null })
      .mockResolvedValueOnce({ data: [file("dernier.webp")], error: null });

    await removeFolder("avatars", userId);

    expect(db.list).toHaveBeenCalledTimes(2);
    expect(db.remove.mock.calls.map(([, paths]) => (paths as string[]).length)).toEqual([100, 1]);
  });

  it("un dossier vide : rien à supprimer", async () => {
    await removeFolder("avatars", userId);

    expect(db.remove).not.toHaveBeenCalled();
  });

  it("une lecture en panne est signalée, et ne fait pas échouer l'appelant", async () => {
    db.list.mockResolvedValue({ data: null, error: boom });

    await expect(removeFolder("avatars", userId)).resolves.toBeUndefined();
    expect(mocks.error).toHaveBeenCalledWith("storage.folder_not_listed", expect.anything());
  });

  it("une suppression en panne est signalée, et ne fait pas échouer l'appelant", async () => {
    db.list.mockResolvedValue({ data: [file("a.webp")], error: null });
    db.remove.mockResolvedValue({ error: boom });

    await expect(removeFolder("avatars", userId)).resolves.toBeUndefined();
    expect(mocks.error).toHaveBeenCalledWith("storage.files_not_removed", expect.anything());
  });
});

describe("photo de profil", () => {
  it("la photo ré-encodée est déposée dans le dossier de la personne, puis retenue", async () => {
    answer("profiles", { data: [{ id: userId }] });

    const { url } = await saveAvatar(userId, new Uint8Array([1]));

    const [bucket, path] = db.upload.mock.calls[0]!;
    expect(bucket).toBe("avatars");
    expect(path).toMatch(new RegExp(`^${userId}/[0-9a-f-]{36}\\.webp$`));
    expect(url).toBe(avatarUrl(path as string));
    expect(stepsOn("profiles")[0]).toContainEqual(["update", [{ avatar_path: path }]]);
    expect(db.list).toHaveBeenCalledWith("avatars", userId, expect.anything());
  });

  it("dépôt impossible : le profil n'est pas touché", async () => {
    db.upload.mockResolvedValue({ error: boom });

    await expect(saveAvatar(userId, new Uint8Array([1]))).rejects.toMatchObject(unavailable);
    expect(stepsOn("profiles")).toEqual([]);
  });

  it.each([
    ["panne de la base", { error: boom }, "SERVICE_UNAVAILABLE"],
    ["profil que la RLS ne laisse pas modifier", { data: [] }, "FORBIDDEN"],
  ])("%s : le fichier déposé est retiré", async (_name, result, code) => {
    answer("profiles", result);

    await expect(saveAvatar(userId, new Uint8Array([1]))).rejects.toMatchObject({ code });
    expect(db.remove).toHaveBeenCalledWith("avatars", [db.upload.mock.calls[0]![1]]);
  });

  it("retirer sa photo efface le chemin puis les fichiers", async () => {
    answer("profiles", { data: [{ id: userId }] });
    db.list.mockResolvedValue({ data: [{ id: "1", name: "vieille.webp" }], error: null });

    await removeAvatar(userId);

    expect(stepsOn("profiles")[0]).toContainEqual(["update", [{ avatar_path: null }]]);
    expect(db.remove).toHaveBeenCalledWith("avatars", [`${userId}/vieille.webp`]);
  });
});

describe("profil", () => {
  const stored = {
    first_name: "Awa",
    last_name: "Diatta",
    country_code: "SN",
    city: "Kafountine",
    bio: null,
    locale: "fr",
    avatar_path: null as string | null,
  };

  it.each([
    ["sans photo", null, null],
    ["avec photo", "a/b.webp", "https://stockage.test/avatars/a/b.webp"],
  ])("lecture %s", async (_name, path, url) => {
    answer("profiles", { data: { ...stored, avatar_path: path } });

    expect(await getOwnProfile(userId)).toEqual({
      firstName: "Awa",
      lastName: "Diatta",
      countryCode: "SN",
      city: "Kafountine",
      bio: null,
      locale: "fr",
      avatarUrl: url,
    });
  });

  it("profil absent : introuvable", async () => {
    answer("profiles", { data: null });

    await expect(getOwnProfile(userId)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("panne de lecture : elle remonte", async () => {
    answer("profiles", { error: boom });

    await expect(getOwnProfile(userId)).rejects.toMatchObject(unavailable);
  });

  const input = { firstName: "Awa", lastName: "Diatta", countryCode: null, city: null, bio: null, locale: "en" as const };

  it("seules les six colonnes modifiables sont écrites, même si l'entrée en porte d'autres", async () => {
    answer("profiles", { data: [{ id: userId }] });

    await updateOwnProfile(userId, { ...input, role: "admin", status: "active" } as typeof input);

    expect(stepsOn("profiles")[0]?.[0]).toEqual([
      "update",
      [{ first_name: "Awa", last_name: "Diatta", country_code: null, city: null, bio: null, locale: "en" }],
    ]);
  });

  it.each([
    ["panne de la base", { error: boom }, "SERVICE_UNAVAILABLE"],
    ["profil que la RLS ne laisse pas modifier", { data: [] }, "FORBIDDEN"],
  ])("écriture, %s : %s", async (_name, result, code) => {
    answer("profiles", result);

    await expect(updateOwnProfile(userId, input)).rejects.toMatchObject({ code });
  });

  it("la langue choisie est retenue dans le cookie du sélecteur de langue", async () => {
    await rememberLocale("en");

    expect(mocks.setCookie).toHaveBeenCalledWith(expect.any(String), "en", expect.objectContaining({ path: "/" }));
  });

  it.each([
    ["fr", "/fr/dashboard/parametres?etat=enregistre"],
    ["en", "/en/dashboard/settings?etat=enregistre"],
  ])("après enregistrement en « %s », retour à %s", async (locale, destination) => {
    answer("profiles", { data: [{ id: userId }] });

    expect(await invoke(updateProfileAction, { user: { id: userId }, input: { ...input, locale } })).toEqual({
      data: { redirectTo: destination },
    });
  });
});

describe("suppression du compte", () => {
  const user = { id: userId, email: "awa@exemple.test", roles: ["user"] } as unknown as CurrentUser;
  const headers = new Headers();
  const photo = {
    id: "photo-1",
    storage_path: "u/p/a-960.webp",
    thumbnail_path: "u/p/a-480.webp",
    medium_path: "u/p/a-960.webp",
  };
  const remove = () => deleteOwnAccount(user, "Fromager2026", headers);
  const answerKept = () => answer("plantations", { data: [{ id, photo }, { id: otherId, photo: null }] });

  it("les photos gardées changent de nom, puis la base efface, puis les dossiers partent", async () => {
    answerKept();

    await remove();

    const named = (index: number) =>
      expect.stringMatching(new RegExp(`^anonyme/${id}/[0-9a-f-]{36}-${index}\\.webp$`)) as unknown;
    expect(db.rpc).toHaveBeenCalledWith("delete_account", {
      p_user_id: userId,
      p_photos: [{ id: "photo-1", storage_path: named(0), thumbnail_path: named(1), medium_path: named(0) }],
    });
    expect(db.copy).toHaveBeenCalledTimes(4);
    expect(db.list.mock.calls.map(([bucket, folder]) => [bucket, folder])).toEqual([
      ["plantation-pending", userId],
      ["plantation-public", userId],
      ["avatars", userId],
      ["shop-logos", userId],
      ["product-photos", userId],
    ]);
    expect(mocks.revalidateTag).toHaveBeenCalledTimes(2);
    expect(mocks.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "account.delete", entityId: userId }));
  });

  it("les arbres approuvés sont lus page par page", async () => {
    const full = Array.from({ length: 200 }, () => ({ id, photo: null }));
    answer("plantations", { data: full }, { data: [] });

    await remove();

    expect(stepsOn("plantations")).toHaveLength(2);
    expect(stepsOn("plantations")[1]).toContainEqual(["range", [200, 399]]);
  });

  it("un superadministrateur est refusé avant toute vérification", async () => {
    await expect(
      deleteOwnAccount({ ...user, roles: ["superadmin"] } as CurrentUser, "Fromager2026", headers),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mocks.signIn).not.toHaveBeenCalled();
  });

  it("un compte sans adresse e-mail est refusé", async () => {
    await expect(
      deleteOwnAccount({ ...user, email: null } as unknown as CurrentUser, "Fromager2026", headers),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("au-delà de la limite d'essais, le mot de passe n'est même pas vérifié", async () => {
    mocks.limit.mockRejectedValueOnce(new AppError("RATE_LIMITED"));

    await expect(remove()).rejects.toMatchObject({ code: "RATE_LIMITED" });
    expect(mocks.signIn).not.toHaveBeenCalled();
  });

  it.each([
    ["mauvais mot de passe", { code: "invalid_credentials" }, "INVALID_CREDENTIALS"],
    ["service d'authentification en panne", { code: "unexpected_failure" }, "SERVICE_UNAVAILABLE"],
  ])("%s : rien n'est touché", async (_name, error, code) => {
    mocks.signIn.mockResolvedValue({ data: {}, error });

    await expect(remove()).rejects.toMatchObject({ code });
    expect(db.calls).toEqual([]);
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("un mot de passe qui ouvre un autre compte ne supprime rien", async () => {
    mocks.signIn.mockResolvedValue({ data: { user: { id: otherId } }, error: null });

    await expect(remove()).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("la session de vérification qui ne se ferme pas est signalée", async () => {
    mocks.signOut.mockResolvedValue({ error: boom });
    answer("plantations", { data: [] });

    await remove();

    expect(mocks.warn).toHaveBeenCalledWith("account.check_session_not_closed", expect.anything());
  });

  it("panne en listant les arbres gardés : la base n'est pas appelée", async () => {
    answer("plantations", { error: boom });

    await expect(remove()).rejects.toMatchObject(unavailable);
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("une photo déjà perdue n'empêche pas de partir", async () => {
    answerKept();
    db.copy.mockResolvedValue({ error: { message: "Object not found" } });

    await remove();

    expect(mocks.warn).toHaveBeenCalledWith("account.photo_missing", expect.anything());
    expect(db.rpc).toHaveBeenCalledOnce();
  });

  it("une copie en panne retire les copies déjà faites, et la base n'est pas appelée", async () => {
    answerKept();
    db.copy.mockResolvedValueOnce({ error: null }).mockResolvedValue({ error: { message: "délai dépassé" } });

    await expect(remove()).rejects.toMatchObject(unavailable);
    expect(mocks.removeFiles).toHaveBeenCalledTimes(2);
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("refus net de la base : les copies sont retirées", async () => {
    answerKept();
    db.rpc.mockResolvedValue({ error: { code: "PL409", message: "photo apparue" } });

    await expect(remove()).rejects.toMatchObject({ code: "CONFLICT" });
    expect(mocks.removeFiles).toHaveBeenCalledTimes(2);
    expect(mocks.recordAudit).not.toHaveBeenCalled();
  });

  it("coupure pendant l'appel : les copies sont gardées, la suppression a peut-être abouti", async () => {
    answerKept();
    db.rpc.mockResolvedValue({ error: boom });

    await expect(remove()).rejects.toMatchObject(unavailable);
    expect(mocks.removeFiles).not.toHaveBeenCalled();
    expect(db.list).not.toHaveBeenCalled();
  });

  it.each([
    ["fr", "/fr/connexion?etat=compte-supprime"],
    ["en", "/en/login?etat=compte-supprime"],
  ])("l'action ferme la session du navigateur et mène à la connexion (%s)", async (locale, destination) => {
    answer("plantations", { data: [] });

    expect(await invoke(deleteAccountAction, { user, headers, input: { password: "Fromager2026", locale } })).toEqual({
      data: { redirectTo: destination },
    });
    expect(mocks.closeSession).toHaveBeenCalledOnce();
  });

  it("l'action ne ferme rien quand la suppression échoue", async () => {
    mocks.signIn.mockResolvedValue({ data: {}, error: { code: "invalid_credentials" } });

    await expect(
      invoke(deleteAccountAction, { user, headers, input: { password: "Mauvais2026", locale: "fr" } }),
    ).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });
    expect(mocks.closeSession).not.toHaveBeenCalled();
  });
});
