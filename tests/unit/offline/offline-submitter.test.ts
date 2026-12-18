// @vitest-environment node
// L'envoi qui ne perd rien : direct quand le réseau répond, gardé sur le téléphone sinon.
import "fake-indexeddb/auto";

import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OWNER_HEADER, SYNC_TAG } from "@/constants/offline";
import { rememberIdentity } from "@/lib/offline/identity";
import { OfflinePlantationSubmitter, scheduleBackgroundSync } from "@/lib/offline/offline-submitter";
import { createOutbox } from "@/lib/offline/outbox";
import { getPlantationSubmitter, type PlantationSubmission, type SubmitResult } from "@/lib/offline/submitter";

const draft: PlantationSubmission = {
  clientId: "6f9a1c1e-3b7a-4d2b-9b1a-0d8f3c2e1a4b",
  photo: new Blob(["pixels"], { type: "image/webp" }),
  data: { country_code: "SN", latitude: 1, longitude: 2, location_source: "manual", planted_on: "2026-12-15" },
};
const identity = async () => ({ userId: "awa", planter: { name: "Awa", countryCode: "SN" }, savedAt: 0 });

function submitter(answer: SubmitResult, options: Partial<ConstructorParameters<typeof OfflinePlantationSubmitter>[0]> = {}) {
  const submit = vi.fn(async () => answer);
  const direct = vi.fn(() => ({ submit }));
  const add = vi.fn(async () => "added" as "added" | "full");
  const onQueued = vi.fn();
  const instance = new OfflinePlantationSubmitter({
    direct,
    identity,
    outbox: { add },
    online: () => true,
    onQueued,
    ...options,
  });
  return { instance, submit, direct, add, onQueued };
}

const failed = (reason: Extract<SubmitResult, { status: "failed" }>["reason"]): SubmitResult => ({
  status: "failed",
  reason,
  fields: [],
});

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("envoi avec repli sur le téléphone", () => {
  it("avec réseau, envoie directement au nom de la personne connue et ne garde rien", async () => {
    const { instance, direct, add } = submitter({ status: "sent", id: "1" });

    expect(await instance.submit(draft)).toEqual({ status: "sent", id: "1" });

    expect(direct).toHaveBeenCalledWith("awa");
    expect(add).not.toHaveBeenCalled();
  });

  it("sans réseau, garde l'arbre sans essayer de l'envoyer", async () => {
    const { instance, submit, add, onQueued } = submitter({ status: "sent", id: "1" }, { online: () => false });

    expect(await instance.submit(draft)).toEqual({ status: "queued" });

    expect(submit).not.toHaveBeenCalled();
    expect(add).toHaveBeenCalledWith("awa", draft);
    expect(onQueued).toHaveBeenCalledOnce();
  });

  it.each(["network", "unavailable"] as const)("envoi coupé (%s) : l'arbre est gardé", async (reason) => {
    const { instance, add } = submitter(failed(reason));

    expect(await instance.submit(draft)).toEqual({ status: "queued" });
    expect(add).toHaveBeenCalledOnce();
  });

  it.each(["invalid", "photo", "unauthenticated", "suspended", "rateLimited"] as const)(
    "refus du serveur (%s) : la personne est prévenue, rien n'est gardé",
    async (reason) => {
      const { instance, add } = submitter(failed(reason));

      expect(await instance.submit(draft)).toEqual(failed(reason));
      expect(add).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["personne inconnue", async () => null],
    ["base illisible", () => Promise.reject(new Error("refusée"))],
  ])("%s : envoi direct, sans file", async (_name, who) => {
    const { instance, direct, add } = submitter(failed("network"), { identity: who });

    expect(await instance.submit(draft)).toEqual(failed("network"));
    expect(direct).toHaveBeenCalledWith(null);
    expect(add).not.toHaveBeenCalled();
  });

  it.each([
    ["la file est pleine", async () => "full" as const],
    ["le téléphone est plein", () => Promise.reject(new DOMException("plein", "QuotaExceededError"))],
  ])("quand %s, le dit sans rien promettre", async (_name, add) => {
    const { instance, onQueued } = submitter(failed("network"), { outbox: { add } });

    expect(await instance.submit(draft)).toEqual(failed("storage"));
    expect(onQueued).not.toHaveBeenCalled();
  });

  it("quand la base refuse d'écrire, rend l'échec d'origine", async () => {
    const add = () => Promise.reject(new Error("refusée"));

    expect(await submitter(failed("unavailable"), { outbox: { add } }).instance.submit(draft)).toEqual(
      failed("unavailable"),
    );
    expect(await submitter(failed("unavailable"), { outbox: { add }, online: () => false }).instance.submit(draft)).toEqual(
      failed("network"),
    );
  });
});

describe("l'envoi en service", () => {
  it("sans réseau, garde l'arbre dans la base du téléphone, photo comprise", async () => {
    await rememberIdentity("awa", { name: "Awa", countryCode: "SN" });
    vi.stubGlobal("navigator", { onLine: false });

    expect(await getPlantationSubmitter().submit(draft)).toEqual({ status: "queued" });

    const [item] = await createOutbox().all();
    expect(item).toMatchObject({ clientId: draft.clientId, userId: "awa", status: "pending" });
    expect(item!.photo.bytes.byteLength).toBe("pixels".length);
  });

  it("avec réseau, dit au serveur à qui est l'arbre", async () => {
    await rememberIdentity("awa", { name: "Awa", countryCode: "SN" });
    vi.stubGlobal("navigator", { onLine: true });
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ data: { id: "1" } }, { status: 201 }));
    vi.stubGlobal("fetch", fetcher);

    expect(await getPlantationSubmitter().submit(draft)).toEqual({ status: "sent", id: "1" });

    expect(new Headers(fetcher.mock.calls[0]![1]?.headers).get(OWNER_HEADER)).toBe("awa");
  });

  it("sans personne connue, envoie avec le fetch du navigateur", async () => {
    vi.stubGlobal("navigator", { onLine: true });
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ data: { id: "1" } }, { status: 201 }));
    vi.stubGlobal("fetch", fetcher);

    await getPlantationSubmitter().submit(draft);

    expect(new Headers(fetcher.mock.calls[0]![1]?.headers).get(OWNER_HEADER)).toBeNull();
  });

  it("une réponse « autre compte » demande de se reconnecter", async () => {
    await rememberIdentity("awa", { name: "Awa", countryCode: "SN" });
    vi.stubGlobal("navigator", { onLine: true });
    vi.stubGlobal("fetch", async () => Response.json({ error: { code: "ACCOUNT_MISMATCH" } }, { status: 409 }));

    expect(await getPlantationSubmitter().submit(draft)).toEqual(failed("unauthenticated"));
  });
});

describe("envoi confié au navigateur", () => {
  it("s'enregistre quand le navigateur sait le faire", async () => {
    const register = vi.fn(async () => {});
    vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => ({ sync: { register } }) } });

    await scheduleBackgroundSync();

    expect(register).toHaveBeenCalledWith(SYNC_TAG);
  });

  it.each([
    ["sans Service Worker", {}],
    ["sans Background Sync", { serviceWorker: { getRegistration: async () => ({}) } }],
    ["refusé", { serviceWorker: { getRegistration: () => Promise.reject(new Error("refus")) } }],
  ])("%s, ne fait rien", async (_name, navigator) => {
    vi.stubGlobal("navigator", navigator);

    await expect(scheduleBackgroundSync()).resolves.toBeUndefined();
  });
});
