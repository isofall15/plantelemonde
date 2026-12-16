// @vitest-environment node
// Services des plantations avec une base et un stockage simulés. Le chemin réel est couvert par
// tests/integration/plantations ; ici, surtout les refus et les pannes.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CurrentUser } from "@/lib/auth/current-user";
import { createPlantation } from "@/services/plantations/create";
import { deletePlantation } from "@/services/plantations/delete";
import { fromDatabase, wasRefused } from "@/services/plantations/errors";
import { getOwnPlantation } from "@/services/plantations/get";
import { listOwnPlantations } from "@/services/plantations/list";
import {
  approvePlantation,
  flagPlantation,
  moderatePlantation,
  rejectPlantation,
  requestCorrection,
} from "@/services/plantations/moderation";
import {
  publishFiles,
  removeFiles,
  removeStaleFiles,
  storePhoto,
  unpublishPlantation,
} from "@/services/plantations/photos";
import { resubmitPlantation } from "@/services/plantations/resubmit";
import { updatePlantation } from "@/services/plantations/update";

type Result = { data?: unknown; error?: unknown; count?: number | null };
type Call = { table: string; steps: [string, unknown[]][] };

const db = vi.hoisted(() => ({
  queued: new Map<string, { data?: unknown; error?: unknown; count?: number | null }[]>(),
  calls: [] as { table: string; steps: [string, unknown[]][] }[],
  rpc: vi.fn(),
  upload: vi.fn(),
  copy: vi.fn(),
  remove: vi.fn(),
  sign: vi.fn(),
}));
const processPhoto = vi.hoisted(() => vi.fn());
const recordAudit = vi.hoisted(() => vi.fn());
const revalidateTag = vi.hoisted(() => vi.fn());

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
    createSignedUrls: (...args: unknown[]) => db.sign(bucket, ...args),
  }),
};

vi.mock("@/lib/supabase/server", () => ({ createServerSupabase: async () => ({ from, storage }) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabase: () => ({ from, storage, rpc: db.rpc }) }));
vi.mock("@/lib/images/process", () => ({ processPhoto }));
vi.mock("@/lib/security/audit", () => ({ recordAudit }));
vi.mock("next/cache", () => ({ revalidateTag }));

/** Prévoit la réponse de la prochaine requête sur cette table. */
function answer(table: string, ...results: Result[]) {
  db.queued.set(table, [...(db.queued.get(table) ?? []), ...results]);
}

const boom = { code: "", message: "connexion coupée" };
const refused = { code: "23514", message: "contrainte refusée" };

const user = "9f1c6c9e-2b1a-4d55-8f4e-0a2b7c3d4e5f";
const id = "3f2b8a52-6c1d-4f0a-9c3e-2b7a1d9e5f10";
const kafountine = { latitude: 12.9234, longitude: -16.7432 };

const input = {
  client_id: "5b0e7a0e-3f55-4a7e-9a52-6d2a2d3a1b11",
  tree_type_id: 1,
  country_code: "SN",
  ...kafountine,
  location_source: "gps" as const,
  planted_on: "2026-12-10",
};

const processed = {
  thumbnail: Buffer.from("miniature"),
  medium: Buffer.from("moyenne"),
  width: 960,
  height: 720,
  dominantColor: "#1e8232",
  location: null as { latitude: number; longitude: number } | null,
};

const photoRow = {
  thumbnail_path: "u/p/a-480.webp",
  medium_path: "u/p/a-960.webp",
  dominant_color: "#1e8232",
  width: 960,
  height: 720,
};
const paths = { storage_path: "u/p/a-960.webp", thumbnail_path: "u/p/a-480.webp", medium_path: "u/p/a-960.webp" };

const ownRow = {
  id,
  status: "pending",
  declared_at: "2026-12-16T10:00:00.123456+00:00",
  photo: photoRow,
};

function answerOwnRead(row: object = ownRow) {
  answer("plantations", { data: row });
}

beforeEach(() => {
  db.queued.clear();
  db.calls.length = 0;
  db.rpc.mockReset().mockResolvedValue({ data: [], error: null });
  db.upload.mockReset().mockResolvedValue({ error: null });
  db.copy.mockReset().mockResolvedValue({ error: null });
  db.remove.mockReset().mockResolvedValue({ error: null });
  db.sign.mockReset().mockImplementation(async (_bucket: string, requested: string[]) => ({
    data: requested.map((path) => ({ path, signedUrl: `https://signe.test/${path}`, error: null })),
    error: null,
  }));
  processPhoto.mockReset().mockResolvedValue(processed);
  recordAudit.mockReset();
  revalidateTag.mockReset();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("erreurs de la base", () => {
  it.each([
    ["PL403", "ACCOUNT_SUSPENDED"],
    ["PL404", "NOT_FOUND"],
    ["PL409", "CONFLICT"],
    ["PL429", "RATE_LIMITED"],
    ["23505", "CONFLICT"],
    ["42501", "FORBIDDEN"],
    ["23503", "VALIDATION_FAILED"],
    ["23514", "VALIDATION_FAILED"],
    ["22P02", "VALIDATION_FAILED"],
    ["57014", "SERVICE_UNAVAILABLE"],
    ["", "SERVICE_UNAVAILABLE"],
    [null, "SERVICE_UNAVAILABLE"],
  ])("%s devient %s", (code, expected) => {
    expect(fromDatabase({ code, message: "détail" }).code).toBe(expected);
  });

  it.each(["PL409", "23514", "22P02", "42501"])("%s est un refus : l'écriture n'a pas eu lieu", (code) => {
    expect(wasRefused({ code })).toBe(true);
  });

  it.each(["", "57014", "08006", undefined])("%s n'en est pas un : l'écriture a peut-être eu lieu", (code) => {
    expect(wasRefused({ code })).toBe(false);
  });
});

describe("fichiers", () => {
  it("dépose deux variantes sous le dossier de la personne et de la plantation", async () => {
    const stored = await storePhoto(user, id, processed);

    expect(stored).toMatchObject({ dominant_color: "#1e8232", width: 960, height: 720, size_bytes: 7 });
    expect(stored.medium_path).toMatch(new RegExp(`^${user}/${id}/[0-9a-f-]{36}-960\\.webp$`));
    expect(stored.thumbnail_path).toBe(stored.medium_path.replace("-960", "-480"));
    expect(stored.storage_path).toBe(stored.medium_path);
    expect(db.upload).toHaveBeenCalledTimes(2);
    expect(db.upload).toHaveBeenCalledWith("plantation-pending", stored.medium_path, processed.medium, {
      contentType: "image/webp",
      cacheControl: "31536000",
    });
  });

  it("tire un nom différent à chaque dépôt", async () => {
    const [first, second] = [await storePhoto(user, id, processed), await storePhoto(user, id, processed)];
    expect(first.medium_path).not.toBe(second.medium_path);
  });

  it("si une variante ne part pas, retire l'autre et le signale", async () => {
    db.upload.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: "stockage plein" } });

    await expect(storePhoto(user, id, processed)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(db.remove).toHaveBeenCalledWith("plantation-pending", [
      expect.stringMatching(/-960\.webp$/),
      expect.stringMatching(/-480\.webp$/),
    ]);
  });

  it("ne demande rien au stockage quand il n'y a rien à supprimer", async () => {
    await removeFiles("plantation-pending", []);
    expect(db.remove).not.toHaveBeenCalled();
  });

  it("une suppression qui échoue est journalisée sans faire échouer l'appelant", async () => {
    db.remove.mockResolvedValue({ error: { message: "indisponible" } });

    await expect(removeFiles("plantation-public", ["a.webp"])).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("plantation.files_not_removed"));
  });

  it("publie au même chemin", async () => {
    await publishFiles(["a.webp", "b.webp"]);
    expect(db.copy.mock.calls).toEqual([
      ["plantation-pending", "a.webp", "a.webp", { destinationBucket: "plantation-public" }],
      ["plantation-pending", "b.webp", "b.webp", { destinationBucket: "plantation-public" }],
    ]);
  });

  it("publier une seconde fois n'est pas une erreur", async () => {
    db.copy.mockResolvedValue({ error: { message: "The resource already exists" } });
    await expect(publishFiles(["a.webp"])).resolves.toBeUndefined();
  });

  it("une copie qui échoue pour une autre raison arrête la publication", async () => {
    db.copy.mockResolvedValue({ error: { message: "Object not found" } });
    await expect(publishFiles(["a.webp"])).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("retire du public toutes les photos de la plantation", async () => {
    answer("plantation_photos", {
      data: [paths, { storage_path: "u/p/b-960.webp", thumbnail_path: "u/p/b-480.webp", medium_path: "u/p/b-960.webp" }],
    });

    await unpublishPlantation(id);

    expect(db.remove).toHaveBeenCalledWith("plantation-public", [
      "u/p/a-960.webp",
      "u/p/a-480.webp",
      "u/p/b-960.webp",
      "u/p/b-480.webp",
    ]);
  });

  it("un retrait dont la lecture échoue est journalisé", async () => {
    answer("plantation_photos", { error: boom });

    await unpublishPlantation(id);

    expect(db.remove).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("plantation.files_not_removed"));
  });

  it("le ménage supprime ce que la base désigne", async () => {
    db.rpc.mockResolvedValue({ data: ["u/vieux.webp"], error: null });

    await removeStaleFiles(user);

    expect(db.rpc).toHaveBeenCalledWith("stale_pending_files", { p_user_id: user, p_limit: 50 });
    expect(db.remove).toHaveBeenCalledWith("plantation-pending", ["u/vieux.webp"]);
  });

  it("un ménage impossible ne fait pas échouer la déclaration", async () => {
    db.rpc.mockResolvedValue({ data: null, error: boom });

    await expect(removeStaleFiles(user)).resolves.toBeUndefined();
    expect(db.remove).not.toHaveBeenCalled();
  });
});

describe("getOwnPlantation", () => {
  it("remplace les chemins par des adresses signées, et ne rend aucun chemin", async () => {
    answerOwnRead();

    const plantation = await getOwnPlantation(user, id);

    expect(plantation.photo).toEqual({
      thumbnail_url: "https://signe.test/u/p/a-480.webp",
      medium_url: "https://signe.test/u/p/a-960.webp",
      dominant_color: "#1e8232",
      width: 960,
      height: 720,
    });
    expect(db.calls[0]!.steps).toContainEqual(["eq", ["user_id", user]]);
  });

  it("sans photo, ne demande aucune adresse", async () => {
    answerOwnRead({ ...ownRow, photo: null });

    expect((await getOwnPlantation(user, id)).photo).toBeNull();
    expect(db.sign).not.toHaveBeenCalled();
  });

  it.each([
    ["absente de la réponse", { data: [], error: null }],
    ["en erreur", { data: [{ path: photoRow.thumbnail_path, signedUrl: "", error: "Object not found" }], error: null }],
  ])("une adresse %s donne photo: null", async (_name, response) => {
    answerOwnRead();
    db.sign.mockResolvedValue(response);

    expect((await getOwnPlantation(user, id)).photo).toBeNull();
  });

  it("un stockage en panne n'est pas une plantation sans photo", async () => {
    answerOwnRead();
    db.sign.mockResolvedValue({ data: null, error: { message: "indisponible" } });

    await expect(getOwnPlantation(user, id)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("introuvable : NOT_FOUND", async () => {
    answer("plantations", { data: null });
    await expect(getOwnPlantation(user, id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("base en panne : SERVICE_UNAVAILABLE", async () => {
    answer("plantations", { error: boom });
    await expect(getOwnPlantation(user, id)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});

describe("listOwnPlantations", () => {
  const rows = (count: number) =>
    Array.from({ length: count }, (_, index) => ({
      ...ownRow,
      photo: null,
      id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    }));

  it("demande une ligne de plus que la page", async () => {
    answer("plantations", { data: rows(3) });

    const page = await listOwnPlantations(user, {});

    expect(page.items).toHaveLength(3);
    expect(page.next_cursor).toBeNull();
    expect(db.calls[0]!.steps).toContainEqual(["limit", [21]]);
    expect(db.calls[0]!.steps).toContainEqual(["eq", ["user_id", user]]);
  });

  it("rend un curseur quand il y a une suite, et s'en sert", async () => {
    answer("plantations", { data: rows(21) }, { data: [] });

    const first = await listOwnPlantations(user, {});
    expect(first.items).toHaveLength(20);

    await listOwnPlantations(user, { cursor: first.next_cursor! });

    const last = first.items.at(-1)!;
    expect(db.calls[1]!.steps).toContainEqual([
      "or",
      [`declared_at.lt."${ownRow.declared_at}",and(declared_at.eq."${ownRow.declared_at}",id.lt.${last.id})`],
    ]);
  });

  it("filtre par statut", async () => {
    answer("plantations", { data: [] });

    await listOwnPlantations(user, { status: "rejected" });

    expect(db.calls[0]!.steps).toContainEqual(["eq", ["status", "rejected"]]);
  });

  it.each([
    ["pas du base64", "%%%"],
    ["pas du JSON", Buffer.from("bonjour").toString("base64url")],
    ["pas une date", Buffer.from(JSON.stringify(["hier", id])).toString("base64url")],
    ["pas un UUID", Buffer.from(JSON.stringify([ownRow.declared_at, "1),or(user_id.neq.0"])).toString("base64url")],
  ])("refuse un curseur qui n'est %s, avant toute requête", async (_name, cursor) => {
    await expect(listOwnPlantations(user, { cursor })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      fields: ["query.cursor"],
    });
    expect(db.calls).toEqual([]);
  });

  it("base en panne : SERVICE_UNAVAILABLE", async () => {
    answer("plantations", { error: boom });
    await expect(listOwnPlantations(user, {})).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});

describe("createPlantation", () => {
  const file = new Uint8Array([1, 2, 3]);

  function answerChecks(overrides: { count?: number; tree?: Result; country?: Result } = {}) {
    answer("plantations", { data: null }, { count: overrides.count ?? 0 });
    answer("tree_types", overrides.tree ?? { data: { id: 1, is_other: false } });
    answer("countries", overrides.country ?? { data: { code: "SN" } });
  }

  it("un envoi déjà reçu rend la déclaration sans toucher à la photo", async () => {
    answer("plantations", { data: { id } }, { data: ownRow });

    const result = await createPlantation(user, input, file);

    expect(result).toMatchObject({ created: false, plantation: { id } });
    expect(processPhoto).not.toHaveBeenCalled();
    expect(db.upload).not.toHaveBeenCalled();
    expect(db.rpc).not.toHaveBeenCalled();
  });

  it("base en panne à la recherche de l'envoi : SERVICE_UNAVAILABLE", async () => {
    answer("plantations", { error: boom });
    await expect(createPlantation(user, input, file)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("base en panne au comptage du jour : SERVICE_UNAVAILABLE", async () => {
    answer("plantations", { data: null }, { error: boom });
    await expect(createPlantation(user, input, file)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("limite du jour atteinte : refus avant de traiter la photo", async () => {
    answer("plantations", { data: null }, { count: 50 });

    await expect(createPlantation(user, input, file)).rejects.toMatchObject({
      code: "RATE_LIMITED",
      retryAfterSeconds: 3600,
    });
    expect(processPhoto).not.toHaveBeenCalled();
  });

  it("un comptage sans valeur ne bloque pas : la base recompte en écrivant", async () => {
    answer("plantations", { data: null }, { count: null }, { data: ownRow });
    answer("tree_types", { data: { id: 1, is_other: false } });
    answer("countries", { data: { code: "SN" } });
    db.rpc.mockResolvedValueOnce({ data: [{ declaration_id: id, created: true }], error: null });

    await expect(createPlantation(user, input, file)).resolves.toMatchObject({ created: true });
  });

  it.each([
    ["type d'arbre inconnu", { tree: { data: null } }, "body.tree_type_id"],
    ["pays inconnu", { country: { data: null } }, "body.country_code"],
    ["« Autre » sans libellé", { tree: { data: { id: 25, is_other: true } } }, "body.other_tree_label"],
  ])("%s : refus avant de traiter la photo", async (_name, overrides, field) => {
    answerChecks(overrides);

    await expect(createPlantation(user, input, file)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      fields: [field],
    });
    expect(processPhoto).not.toHaveBeenCalled();
  });

  it.each([
    ["des types d'arbres", { tree: { error: boom } }],
    ["des pays", { country: { error: boom } }],
  ])("lecture %s en panne : SERVICE_UNAVAILABLE", async (_name, overrides) => {
    answerChecks(overrides);
    await expect(createPlantation(user, input, file)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("« Autre » avec libellé cherche le type « Autre »", async () => {
    answerChecks({ tree: { data: { id: 25, is_other: true } } });
    answerOwnRead();
    db.rpc.mockResolvedValueOnce({ data: [{ declaration_id: id, created: true }], error: null });

    const { tree_type_id: _unused, ...rest } = input;
    void _unused;
    await createPlantation(user, { ...rest, other_tree_label: "Néré" }, file);

    const lookup = db.calls.find((call) => call.table === "tree_types");
    expect(lookup!.steps).toContainEqual(["eq", ["is_other", true]]);
    expect(db.rpc.mock.calls[0]![1].p_content).toMatchObject({ tree_type_id: 25, other_tree_label: "Néré" });
  });

  it("écrit la déclaration et sa photo en un appel, avec les signalements", async () => {
    answerChecks();
    answerOwnRead();
    processPhoto.mockResolvedValue({ ...processed, location: { latitude: 48.85, longitude: 2.35 } });
    db.rpc.mockResolvedValueOnce({ data: [{ declaration_id: id, created: true }], error: null });

    const result = await createPlantation(user, input, file);

    expect(result.created).toBe(true);
    expect(db.rpc).toHaveBeenCalledWith("create_plantation", {
      p_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      p_user_id: user,
      p_content: {
        client_id: input.client_id,
        tree_type_id: 1,
        other_tree_label: null,
        country_code: "SN",
        city: null,
        ...kafountine,
        location_source: "gps",
        accuracy_m: null,
        planted_on: "2026-12-10",
        message: null,
      },
      p_photo: expect.objectContaining({ width: 960, size_bytes: 7 }),
      p_review_reasons: ["photo_location_mismatch"],
    });
    expect(db.remove).not.toHaveBeenCalled();
  });

  describe("position de la photo lue par le navigateur, avant compression", () => {
    const paris = { latitude: 48.85, longitude: 2.35 };

    async function reasonsFor(inPhoto: typeof processed.location, inRequest: typeof processed.location) {
      answerChecks();
      answerOwnRead();
      processPhoto.mockResolvedValue({ ...processed, location: inPhoto });
      db.rpc.mockResolvedValueOnce({ data: [{ declaration_id: id, created: true }], error: null });

      await createPlantation(user, { ...input, ...(inRequest ? { photo_location: inRequest } : {}) }, file);

      return db.rpc.mock.calls[0]![1].p_review_reasons as string[];
    }

    it("loin du point déclaré : signalée", async () => {
      expect(await reasonsFor(null, paris)).toEqual(["photo_location_mismatch"]);
    });

    it("près du point déclaré : rien à signaler", async () => {
      expect(await reasonsFor(null, kafountine)).toEqual([]);
    });

    it("la position encore inscrite dans le fichier l'emporte sur celle annoncée", async () => {
      expect(await reasonsFor(paris, kafountine)).toEqual(["photo_location_mismatch"]);
    });

    it("n'est pas enregistrée avec la déclaration", async () => {
      await reasonsFor(null, paris);

      expect(db.rpc.mock.calls[0]![1].p_content).not.toHaveProperty("photo_location");
    });
  });

  it("refus de la base : les fichiers déposés sont retirés", async () => {
    answerChecks();
    db.rpc.mockResolvedValueOnce({ data: null, error: refused });

    await expect(createPlantation(user, input, file)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect(db.remove).toHaveBeenCalledWith("plantation-pending", [
      expect.stringMatching(/-960\.webp$/),
      expect.stringMatching(/-480\.webp$/),
    ]);
  });

  it("coupure pendant l'écriture : les fichiers restent, la ligne existe peut-être", async () => {
    answerChecks();
    db.rpc.mockResolvedValueOnce({ data: null, error: boom });

    await expect(createPlantation(user, input, file)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(db.remove).not.toHaveBeenCalled();
  });

  it("réponse vide de la base : SERVICE_UNAVAILABLE", async () => {
    answerChecks();

    await expect(createPlantation(user, input, file)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("devancée par le même envoi : retire ses propres fichiers et rend celui qui a gagné", async () => {
    answerChecks();
    answerOwnRead();
    db.rpc.mockResolvedValueOnce({ data: [{ declaration_id: id, created: false }], error: null });

    const result = await createPlantation(user, input, file);

    expect(result).toMatchObject({ created: false, plantation: { id } });
    expect(db.remove).toHaveBeenCalledWith("plantation-pending", [
      expect.stringMatching(/-960\.webp$/),
      expect.stringMatching(/-480\.webp$/),
    ]);
  });
});

describe("updatePlantation", () => {
  const stored = {
    status: "pending",
    correction_requested_at: null,
    updated_at: "2026-12-16T10:00:00.123456+00:00",
    country_code: "SN",
    ...kafountine,
    review_reasons: [] as string[],
  };
  const file = new Uint8Array([1, 2, 3]);

  function answerStored(changes: object = {}) {
    answer("plantations", { data: { ...stored, ...changes } });
  }

  beforeEach(() => {
    db.rpc.mockImplementation(async (name: string) => ({ data: name === "stale_pending_files" ? [] : null, error: null }));
  });

  it("sans champ ni photo : refus, avant toute requête", async () => {
    await expect(updatePlantation(user, id, {}, null)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect(db.calls).toEqual([]);
  });

  it("base en panne : SERVICE_UNAVAILABLE", async () => {
    answer("plantations", { error: boom });
    await expect(updatePlantation(user, id, { message: "x" }, null)).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
    });
  });

  it("introuvable, ou à quelqu'un d'autre : NOT_FOUND", async () => {
    answer("plantations", { data: null });
    await expect(updatePlantation(user, id, { message: "x" }, null)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it.each(["approved", "flagged"])("%s : CONFLICT, avant de traiter la photo", async (status) => {
    answerStored({ status });
    await expect(updatePlantation(user, id, {}, file)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(processPhoto).not.toHaveBeenCalled();
  });

  it.each([
    ["en attente", {}],
    ["refusée", { status: "rejected" }],
    ["signalée avec une correction demandée", { status: "flagged", correction_requested_at: "2026-12-16T09:00:00Z" }],
  ])("%s : modifiable", async (_name, state) => {
    answerStored(state);
    answerOwnRead();

    await updatePlantation(user, id, { message: "après" }, null);

    expect(db.rpc).toHaveBeenCalledWith("revise_plantation", {
      p_id: id,
      p_user_id: user,
      p_resubmit: false,
      p_content: { message: "après" },
      p_review_reasons: [],
      p_expected_updated_at: stored.updated_at,
    });
  });

  it("un type connu ne garde pas de libellé", async () => {
    answerStored();
    answer("tree_types", { data: { id: 3, is_other: false } });
    answerOwnRead();

    await updatePlantation(user, id, { tree_type_id: 3, other_tree_label: "de trop" }, null);

    expect(db.rpc.mock.calls[0]![1].p_content).toEqual({ tree_type_id: 3 });
  });

  it("un libellé seul fait passer à « Autre »", async () => {
    answerStored();
    answer("tree_types", { data: { id: 25, is_other: true } });
    answerOwnRead();

    await updatePlantation(user, id, { other_tree_label: "Néré" }, null);

    expect(db.rpc.mock.calls[0]![1].p_content).toEqual({ tree_type_id: 25, other_tree_label: "Néré" });
  });

  it("un pays inconnu est refusé", async () => {
    answerStored();
    answer("countries", { data: null });

    await expect(updatePlantation(user, id, { country_code: "QQ" }, null)).rejects.toMatchObject({
      fields: ["body.country_code"],
    });
  });

  it("changer de pays refait le contrôle avec le point enregistré", async () => {
    answerStored();
    answer("countries", { data: { code: "FR" } });
    answerOwnRead();

    await updatePlantation(user, id, { country_code: "FR" }, null);

    expect(db.rpc.mock.calls[0]![1].p_review_reasons).toEqual(["country_mismatch"]);
  });

  it("sans nouvelle photo, le signalement de l'ancienne reste", async () => {
    answerStored({ review_reasons: ["country_unknown", "photo_location_mismatch"] });
    answerOwnRead();

    await updatePlantation(user, id, { message: "après" }, null);

    expect(db.rpc.mock.calls[0]![1].p_review_reasons).toEqual(["photo_location_mismatch"]);
  });

  it("une nouvelle photo remplace ce signalement par le sien", async () => {
    answerStored({ review_reasons: ["photo_location_mismatch"] });
    answerOwnRead();
    processPhoto.mockResolvedValue({ ...processed, location: kafountine });

    await updatePlantation(user, id, {}, file);

    const call = db.rpc.mock.calls[0]![1];
    expect(call.p_review_reasons).toEqual([]);
    expect(call.p_photo).toMatchObject({ width: 960 });
    expect(db.upload).toHaveBeenCalledTimes(2);
  });

  it("refus de la base : la nouvelle photo est retirée", async () => {
    answerStored();
    db.rpc.mockResolvedValue({ data: null, error: refused });

    await expect(updatePlantation(user, id, {}, file)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect(db.remove).toHaveBeenCalledOnce();
  });

  it("coupure : la nouvelle photo reste", async () => {
    answerStored();
    db.rpc.mockResolvedValue({ data: null, error: boom });

    await expect(updatePlantation(user, id, {}, file)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(db.remove).not.toHaveBeenCalled();
  });

  it("refus sans photo jointe : rien à retirer", async () => {
    answerStored();
    db.rpc.mockResolvedValue({ data: null, error: refused });

    await expect(updatePlantation(user, id, { message: "x" }, null)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect(db.remove).not.toHaveBeenCalled();
  });
});

describe("resubmitPlantation", () => {
  it("demande la nouvelle soumission au nom de la personne, puis relit", async () => {
    db.rpc.mockResolvedValue({ data: null, error: null });
    answerOwnRead();

    await expect(resubmitPlantation(user, id)).resolves.toMatchObject({ id });
    expect(db.rpc).toHaveBeenCalledWith("revise_plantation", { p_id: id, p_user_id: user, p_resubmit: true });
  });

  it.each([
    ["PL404", "NOT_FOUND"],
    ["PL409", "CONFLICT"],
  ])("%s devient %s", async (code, expected) => {
    db.rpc.mockResolvedValue({ data: null, error: { code } });
    await expect(resubmitPlantation(user, id)).rejects.toMatchObject({ code: expected });
  });
});

describe("deletePlantation", () => {
  const found = { status: "pending", photos: [paths] };

  it("supprime la ligne avec la session de la personne, puis les fichiers des deux buckets", async () => {
    answer("plantations", { data: found }, { data: [{ id }] });

    await deletePlantation(user, id);

    const removal = db.calls[1]!;
    expect(removal.steps.map(([step]) => step)).toContain("delete");
    expect(removal.steps).toContainEqual(["eq", ["user_id", user]]);
    expect(db.remove.mock.calls).toEqual([
      ["plantation-pending", ["u/p/a-960.webp", "u/p/a-480.webp"]],
      ["plantation-public", ["u/p/a-960.webp", "u/p/a-480.webp"]],
    ]);
  });

  it.each([
    ["introuvable", [{ data: null }], "NOT_FOUND"],
    ["approuvée", [{ data: { ...found, status: "approved" } }], "CONFLICT"],
    ["approuvée entre la lecture et la suppression", [{ data: found }, { data: [] }], "CONFLICT"],
    ["lecture en panne", [{ error: boom }], "SERVICE_UNAVAILABLE"],
    ["suppression en panne", [{ data: found }, { error: boom }], "SERVICE_UNAVAILABLE"],
  ] as [string, Result[], string][])("%s : %s, aucun fichier touché", async (_name, results, code) => {
    answer("plantations", ...results);

    await expect(deletePlantation(user, id)).rejects.toMatchObject({ code });
    expect(db.remove).not.toHaveBeenCalled();
  });
});

describe("modération", () => {
  const moderator: CurrentUser = { id: "mod", email: null, status: "active", roles: ["user", "moderator"] };
  const context = { actor: moderator, headers: new Headers() };
  const seen_at = "2026-12-16T10:00:00.123456+00:00";
  const row = { status: "pending", user_id: user, photo: paths };

  function answerDecision(found: object = row, written: Result = { data: [{ id }] }) {
    answer("plantations", { data: found }, written);
  }

  it.each([
    ["un simple utilisateur", { ...moderator, roles: ["user"] }],
    ["un planteur", { ...moderator, roles: ["user", "planter"] }],
    ["un modérateur suspendu", { ...moderator, status: "suspended" }],
  ] as [string, CurrentUser][])("%s est refusé avant toute requête", async (_name, actor) => {
    await expect(moderatePlantation(id, { action: "approve", seen_at }, { ...context, actor })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(db.calls).toEqual([]);
  });

  it.each(["moderator", "admin", "superadmin"] as const)("%s est admis", async (role) => {
    answerDecision();
    answer("notifications", {});

    await expect(
      approvePlantation(id, { seen_at }, { ...context, actor: { ...moderator, roles: [role] } }),
    ).resolves.toEqual({ id, status: "approved" });
  });

  it("introuvable : NOT_FOUND", async () => {
    answer("plantations", { data: null });
    await expect(approvePlantation(id, { seen_at }, context)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("base en panne : SERVICE_UNAVAILABLE", async () => {
    answer("plantations", { error: boom });
    await expect(approvePlantation(id, { seen_at }, context)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it.each([
    ["sans photo", { ...row, photo: null }],
    ["déjà approuvée", { ...row, status: "approved" }],
  ])("approuver une déclaration %s : CONFLICT, rien n'est copié", async (_name, found) => {
    answer("plantations", { data: found });

    await expect(approvePlantation(id, { seen_at }, context)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(db.copy).not.toHaveBeenCalled();
  });

  it("approuver : copie d'abord, écrit ensuite, puis notifie, journalise et revalide", async () => {
    answerDecision();
    answer("notifications", {});

    await approvePlantation(id, { seen_at }, context);

    expect(db.copy).toHaveBeenCalledTimes(2);
    const written = db.calls[1]!;
    expect(written.steps).toContainEqual([
      "update",
      [{ status: "approved", moderation_note: null, correction_requested_at: null }],
    ]);
    expect(written.steps).toContainEqual(["eq", ["updated_at", seen_at]]);
    expect(db.calls[2]!.steps).toContainEqual([
      "insert",
      [{ user_id: user, type: "plantation.approved", payload: { plantation_id: id } }],
    ]);
    expect(recordAudit).toHaveBeenCalledWith({
      action: "plantation.approve",
      entity: "plantation",
      entityId: id,
      actorId: "mod",
      headers: context.headers,
      metadata: { from: "pending", to: "approved" },
    });
    expect(revalidateTag.mock.calls).toEqual([
      ["statistics", "max"],
      ["map", "max"],
    ]);
  });

  it("si la copie échoue, rien n'est décidé", async () => {
    answer("plantations", { data: row });
    db.copy.mockResolvedValue({ error: { message: "indisponible" } });

    await expect(approvePlantation(id, { seen_at }, context)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(db.calls).toHaveLength(1);
  });

  it("version dépassée : les fichiers copiés repartent", async () => {
    answer("plantations", { data: row }, { data: [] }, { data: { status: "pending" } });
    answer("plantation_photos", { data: [paths] });

    await expect(approvePlantation(id, { seen_at }, context)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(db.remove).toHaveBeenCalledWith("plantation-public", ["u/p/a-960.webp", "u/p/a-480.webp"]);
    expect(recordAudit).not.toHaveBeenCalled();
  });

  it("devancée par une autre approbation : les fichiers restent", async () => {
    answer("plantations", { data: row }, { data: [] }, { data: { status: "approved" } });

    await expect(approvePlantation(id, { seen_at }, context)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(db.remove).not.toHaveBeenCalled();
  });

  it("état impossible à relire après un échec : rien n'est retiré, et c'est journalisé", async () => {
    answer("plantations", { data: row }, { data: [] }, { error: boom });

    await expect(approvePlantation(id, { seen_at }, context)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(db.remove).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("plantation.withdrawal_skipped"));
  });

  it("refus de la base à l'écriture : traduit", async () => {
    answerDecision(row, { error: { code: "42501" } });

    await expect(rejectPlantation(id, { seen_at, reason: "non" }, context)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("refuser : motif enregistré, planteur prévenu, cache intact", async () => {
    answerDecision();
    answer("notifications", {});

    await expect(rejectPlantation(id, { seen_at, reason: "Pas un arbre." }, context)).resolves.toEqual({
      id,
      status: "rejected",
    });
    expect(db.calls[1]!.steps).toContainEqual([
      "update",
      [{ status: "rejected", moderation_note: "Pas un arbre.", correction_requested_at: null }],
    ]);
    expect(db.copy).not.toHaveBeenCalled();
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("demander une correction : message et date enregistrés", async () => {
    answerDecision();
    answer("notifications", {});

    await requestCorrection(id, { seen_at, message: "Photo floue." }, context);

    expect(db.calls[1]!.steps).toContainEqual([
      "update",
      [{ status: "rejected", moderation_note: "Photo floue.", correction_requested_at: expect.any(String) }],
    ]);
  });

  it.each([
    ["avec motif", { seen_at, reason: "Doublon ?" }, "Doublon ?"],
    ["sans motif", { seen_at }, null],
  ])("signaler %s : aucune notification", async (_name, decision, note) => {
    answerDecision();

    await expect(flagPlantation(id, decision, context)).resolves.toEqual({ id, status: "flagged" });

    expect(db.calls[1]!.steps).toContainEqual([
      "update",
      [{ status: "flagged", moderation_note: note, correction_requested_at: null }],
    ]);
    expect(db.calls.map((call) => call.table)).not.toContain("notifications");
  });

  it("retirer un arbre approuvé : photos retirées du public, cache expiré sur-le-champ", async () => {
    answerDecision({ ...row, status: "approved" });
    answer("plantation_photos", { data: [paths] });

    await flagPlantation(id, { seen_at }, context);

    expect(db.remove).toHaveBeenCalledWith("plantation-public", ["u/p/a-960.webp", "u/p/a-480.webp"]);
    expect(revalidateTag.mock.calls).toEqual([
      ["statistics", { expire: 0 }],
      ["map", { expire: 0 }],
    ]);
  });

  it("planteur dont le compte a été supprimé : personne à prévenir", async () => {
    answerDecision({ ...row, user_id: null });

    await expect(approvePlantation(id, { seen_at }, context)).resolves.toEqual({ id, status: "approved" });
    expect(db.calls.map((call) => call.table)).not.toContain("notifications");
  });

  it("une notification qui échoue ne défait pas la décision", async () => {
    answerDecision();
    answer("notifications", { error: boom });

    await expect(approvePlantation(id, { seen_at }, context)).resolves.toEqual({ id, status: "approved" });
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("plantation.notification_failed"));
  });
});
