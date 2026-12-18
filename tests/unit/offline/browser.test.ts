// Ce qui dépend du navigateur : place du téléphone, installation, mise en cache d'avance, mise à
// jour du Service Worker, déclencheurs d'envoi et messages entre onglets.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LOW_STORAGE_BYTES, WARM_MESSAGE } from "@/constants/offline";
import { announceOutbox, rememberUnsent, subscribeOutbox, unsentCount } from "@/lib/offline/events";
import { savesData } from "@/lib/offline/network";
import { isStorageLow, readStorageLow, requestPersistence } from "@/lib/offline/storage-quota";
import { MIN_RETRY_MS, QUEUED_RETRY_MS, startSyncTriggers } from "@/lib/offline/sync-triggers";
import { currentPageResources, planterResources, warmCaches } from "@/lib/offline/warm";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
  window.localStorage.clear();
  document.cookie = "ptm_signed_in=; Max-Age=0; Path=/";
});

describe("place du téléphone", () => {
  const giga = 1024 ** 3;

  it.each([
    [{ quota: giga, usage: 0 }, false],
    [{ quota: giga, usage: giga * 0.95 }, true],
    [{ quota: LOW_STORAGE_BYTES * 2, usage: LOW_STORAGE_BYTES + 1 }, true],
    [{}, false],
    [{ quota: 0, usage: 0 }, false],
  ])("%j : presque pleine = %s", (estimate, low) => {
    expect(isStorageLow(estimate)).toBe(low);
  });

  it("se tait quand le navigateur ne sait pas répondre", async () => {
    expect(await readStorageLow({} as StorageManager)).toBe(false);
    expect(await readStorageLow({ estimate: () => Promise.reject(new Error()) } as unknown as StorageManager)).toBe(false);
    expect(await readStorageLow({ estimate: async () => ({ quota: 100, usage: 99 }) } as unknown as StorageManager)).toBe(true);
    expect(await readStorageLow()).toBe(false);
  });

  it("demande à ne pas être effacé, une seule fois", async () => {
    const persist = vi.fn(async () => true);

    expect(await requestPersistence({ persist, persisted: async () => false } as unknown as StorageManager)).toBe(true);
    expect(await requestPersistence({ persist, persisted: async () => true } as unknown as StorageManager)).toBe(true);
    expect(persist).toHaveBeenCalledOnce();
  });

  it("accepte un refus", async () => {
    expect(await requestPersistence({} as StorageManager)).toBe(false);
    expect(await requestPersistence({ persist: () => Promise.reject(new Error()) } as unknown as StorageManager)).toBe(false);
    expect(await requestPersistence()).toBe(false);
  });
});

describe("connexion", () => {
  it.each([
    [{ connection: { saveData: true } }, true],
    [{ connection: { effectiveType: "2g" } }, true],
    [{ connection: { effectiveType: "slow-2g" } }, true],
    [{ connection: { effectiveType: "4g" } }, false],
    [{}, false],
  ])("%j : économiser = %s", (source, expected) => {
    expect(savesData(source as unknown as Navigator)).toBe(expected);
  });

  it("lit celle du navigateur", () => {
    expect(savesData()).toBe(false);
  });
});

describe("messages sur la file", () => {
  it("retient le nombre d'arbres en attente et l'efface quand il n'y en a plus", () => {
    rememberUnsent(3);
    expect(unsentCount()).toBe(3);

    rememberUnsent(0);
    expect(unsentCount()).toBe(0);
    expect(window.localStorage).toHaveLength(0);
  });

  it("un stockage refusé n'est pas une erreur", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("refusé");
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("refusé");
    });

    expect(unsentCount()).toBe(0);
    expect(() => rememberUnsent(0)).not.toThrow();
  });

  it("prévient la page, puis plus rien après désabonnement", () => {
    const listener = vi.fn();
    const stop = subscribeOutbox(listener);

    announceOutbox(2);
    stop();
    announceOutbox(1);

    expect(listener).toHaveBeenCalledOnce();
  });

  it("entend ce qu'un autre onglet ou le Service Worker annonce", async () => {
    const listener = vi.fn();
    const stop = subscribeOutbox(listener);
    const other = new BroadcastChannel("ptm-outbox");

    other.postMessage(4);

    await vi.waitFor(() => expect(listener).toHaveBeenCalled());
    expect(unsentCount()).toBe(4);
    other.close();
    stop();
  });

  it("marche sans BroadcastChannel", () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    const listener = vi.fn();
    const stop = subscribeOutbox(listener);

    announceOutbox(1);
    stop();

    expect(listener).toHaveBeenCalledOnce();
  });
});

describe("mise en cache d'avance", () => {
  const worker = () => ({ postMessage: vi.fn() }) as unknown as ServiceWorker & { postMessage: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    vi.spyOn(performance, "getEntriesByType").mockReturnValue([
      { name: `${window.location.origin}/_next/static/chunks/a.js` },
      { name: `${window.location.origin}/api/auth/session` },
      { name: "https://ailleurs.example/_next/static/b.js" },
    ] as PerformanceEntry[]);
  });

  it("à la première visite, garde la page affichée et ses fichiers, rien d'autre", async () => {
    const target = worker();

    await warmCaches(target, "fr", true);

    expect(target.postMessage).toHaveBeenCalledWith({
      type: WARM_MESSAGE,
      urls: currentPageResources(),
    });
    expect(currentPageResources()).toEqual(["/", "/_next/static/chunks/a.js"]);
  });

  it("pour une personne connectée, garde de quoi planter et lire, une fois par jour", async () => {
    vi.stubGlobal("caches", { match: async () => new Response() });
    document.cookie = "ptm_signed_in=1; Path=/";
    const target = worker();
    const day = 24 * 60 * 60 * 1000;

    await warmCaches(target, "en", false, day * 10);
    await warmCaches(target, "en", false, day * 10 + 1000);
    await warmCaches(target, "en", false, day * 12);

    expect(target.postMessage).toHaveBeenCalledTimes(2);
    expect(target.postMessage).toHaveBeenCalledWith({ type: WARM_MESSAGE, urls: planterResources("en") });
    expect(planterResources("en")).toEqual([
      "/api/references/tree-types?locale=en",
      "/api/references/countries?locale=en",
      "/en",
      "/en/statistics",
      "/en/gallery",
    ]);
  });

  it("ne télécharge rien en mode économie de données, ni pour un visiteur, ni sans stockage", async () => {
    const target = worker();

    await warmCaches(target, "fr", false);
    document.cookie = "ptm_signed_in=1; Path=/";
    vi.stubGlobal("navigator", { connection: { saveData: true } });
    await warmCaches(target, "fr", false);
    vi.unstubAllGlobals();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("plein");
    });
    await warmCaches(target, "fr", false);

    expect(target.postMessage).not.toHaveBeenCalled();
  });

  it("reprend ce qui manque quand une coupure a interrompu la préparation", async () => {
    document.cookie = "ptm_signed_in=1; Path=/";
    const kept = new Set(["/api/references/tree-types?locale=fr", "/fr"]);
    vi.stubGlobal("caches", { match: async (url: string) => (kept.has(url) ? new Response() : undefined) });
    const target = worker();
    const day = 24 * 60 * 60 * 1000;

    await warmCaches(target, "fr", false, day * 10);
    await warmCaches(target, "fr", false, day * 10 + 1000);
    for (const url of planterResources("fr")) kept.add(url);
    await warmCaches(target, "fr", false, day * 10 + 2000);

    expect(target.postMessage).toHaveBeenCalledTimes(2);
    expect(target.postMessage).toHaveBeenLastCalledWith({
      type: WARM_MESSAGE,
      urls: ["/api/references/countries?locale=fr", "/fr/statistiques", "/fr/galerie"],
    });
  });
});

describe("déclencheurs d'envoi", () => {
  function triggers(retryAt: number | null = null) {
    const syncOutbox = vi.fn(async () => ({ sent: 0, retryAt }));
    const load = vi.fn(async () => ({ syncOutbox }));
    return { load, syncOutbox, handle: startSyncTriggers(load) };
  }
  const online = (value: boolean) => vi.spyOn(navigator, "onLine", "get").mockReturnValue(value);
  const settle = () => vi.advanceTimersByTimeAsync(0);

  beforeEach(() => {
    vi.useFakeTimers();
    online(true);
  });

  it("sans rien à envoyer, ne charge même pas le code d'envoi", async () => {
    const { load, handle } = triggers();
    await settle();
    window.dispatchEvent(new Event("online"));
    await settle();

    expect(load).not.toHaveBeenCalled();
    handle.stop();
  });

  it("envoie à l'ouverture, au retour du réseau et au retour sur l'application", async () => {
    rememberUnsent(1);
    const { syncOutbox, handle } = triggers();
    await settle();

    window.dispatchEvent(new Event("online"));
    await settle();
    document.dispatchEvent(new Event("visibilitychange"));
    await settle();

    expect(syncOutbox).toHaveBeenCalledTimes(3);
    handle.stop();
    window.dispatchEvent(new Event("online"));
    await handle.run();
    expect(syncOutbox).toHaveBeenCalledTimes(3);
  });

  it("n'essaie pas sans réseau, ni quand la page est cachée", async () => {
    rememberUnsent(1);
    online(false);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    const { syncOutbox, handle } = triggers();

    document.dispatchEvent(new Event("visibilitychange"));
    await handle.run();

    expect(syncOutbox).not.toHaveBeenCalled();
    handle.stop();
  });

  it("revient à l'heure demandée, jamais en boucle serrée", async () => {
    rememberUnsent(1);
    vi.setSystemTime(0);
    const { syncOutbox, handle } = triggers(1);
    await settle();

    await vi.advanceTimersByTimeAsync(MIN_RETRY_MS - 1);
    expect(syncOutbox).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(syncOutbox).toHaveBeenCalledTimes(2);
    handle.stop();
  });

  it("après un arbre gardé malgré le réseau, réessaie un peu plus tard", async () => {
    const { syncOutbox, handle } = triggers();

    announceOutbox(1);
    await vi.advanceTimersByTimeAsync(QUEUED_RETRY_MS - 1);
    expect(syncOutbox).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(syncOutbox).toHaveBeenCalledOnce();

    // Un arbre qui part ne programme rien.
    announceOutbox(0);
    await vi.advanceTimersByTimeAsync(QUEUED_RETRY_MS);
    expect(syncOutbox).toHaveBeenCalledOnce();
    handle.stop();
  });

  it("une erreur au chargement n'arrête rien", async () => {
    rememberUnsent(1);
    const load = vi.fn(() => Promise.reject(new Error("hors ligne")));

    const handle = startSyncTriggers(load);

    await expect(handle.run()).resolves.toBeUndefined();
    handle.stop();
  });
});
