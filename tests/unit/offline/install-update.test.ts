// Installation sur l'écran d'accueil et mise à jour maîtrisée du Service Worker.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { registerServiceWorker } from "@/lib/offline/service-worker";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.localStorage.clear();
});

describe("installation", () => {
  // Le module retient la proposition du navigateur : chaque test repart d'un module neuf.
  async function freshInstall() {
    vi.resetModules();
    return import("@/lib/offline/install");
  }

  function offer(outcome: "accepted" | "dismissed") {
    const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
      prompt: vi.fn(async () => {}),
      userChoice: Promise.resolve({ outcome }),
    });
    window.dispatchEvent(event);
    return event;
  }

  it("ne propose rien tant que le navigateur ne sait pas installer", async () => {
    const install = await freshInstall();

    expect(install.installState()).toBe("none");
    await expect(install.install()).resolves.toBeUndefined();
  });

  it("retient la proposition du navigateur et empêche sa propre bannière", async () => {
    const install = await freshInstall();
    const listener = vi.fn();
    const unsubscribe = install.subscribeInstall(listener);
    const stop = install.captureInstallPrompt();

    const event = offer("accepted");

    expect(event.defaultPrevented).toBe(true);
    expect(install.installState()).toBe("prompt");
    await install.install();
    expect(event.prompt).toHaveBeenCalledOnce();
    expect(install.installState()).toBe("none");
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    stop();
    offer("accepted");
    expect(install.installState()).toBe("none");
  });

  it("un refus est retenu, même après une déconnexion", async () => {
    const install = await freshInstall();
    const stop = install.captureInstallPrompt();
    offer("dismissed");

    await install.install();
    offer("accepted");

    expect(window.localStorage.getItem(install.DISMISSED_KEY)).toBe("1");
    expect(install.DISMISSED_KEY.startsWith("ptm")).toBe(false);
    expect(install.installState()).toBe("none");
    stop();
  });

  it("l'application installée n'est plus proposée", async () => {
    const install = await freshInstall();
    const stop = install.captureInstallPrompt();
    offer("accepted");

    window.dispatchEvent(new Event("appinstalled"));
    expect(install.installState()).toBe("none");

    offer("accepted");
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    expect(install.installState()).toBe("none");
    stop();
  });

  it("sur iPhone et iPad, montre le geste", async () => {
    const install = await freshInstall();
    const safari = { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)", maxTouchPoints: 5 };

    expect(install.isIos(safari)).toBe(true);
    expect(install.isIos({ userAgent: "Mozilla/5.0 (Macintosh)", maxTouchPoints: 5 })).toBe(true);
    expect(install.isIos({ userAgent: "Mozilla/5.0 (Macintosh)", maxTouchPoints: 0 })).toBe(false);
    expect(install.isIos({ userAgent: "Android", maxTouchPoints: 5 })).toBe(false);

    vi.stubGlobal("navigator", safari);
    expect(install.installState()).toBe("ios");
    vi.stubGlobal("navigator", { ...safari, standalone: true });
    expect(install.installState()).toBe("none");
  });

  it("un stockage refusé n'est pas une erreur", async () => {
    const install = await freshInstall();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("plein");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("refusé");
    });

    expect(() => install.dismissInstall()).not.toThrow();
    expect(install.installState()).toBe("none");
  });
});

describe("mise à jour du Service Worker", () => {
  class Worker extends EventTarget {
    state = "installing";
    postMessage = vi.fn();
  }

  class Registration extends EventTarget {
    waiting: Worker | null = null;
    installing: Worker | null = null;
  }

  class Container extends EventTarget {
    controller: object | null = {};
    registration = new Registration();
    register = vi.fn(async () => this.registration);
    ready = Promise.resolve({ active: new Worker() });
  }

  let container: Container;
  const onUpdate = vi.fn();
  const reload = vi.fn();

  beforeEach(() => {
    container = new Container();
    onUpdate.mockReset();
    reload.mockReset();
    vi.spyOn(performance, "getEntriesByType").mockReturnValue([]);
  });

  const register = () =>
    registerServiceWorker({ locale: "fr", onUpdate, reload, container: container as unknown as ServiceWorkerContainer });

  it("s'installe à la racine, sans rien proposer", async () => {
    await register();

    expect(container.register).toHaveBeenCalledWith("/sw.js", { scope: "/", updateViaCache: "none" });
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("à la première visite, demande de garder la page affichée", async () => {
    container.controller = null;
    const active = new Worker();
    container.ready = Promise.resolve({ active });

    await register();

    expect(active.postMessage).toHaveBeenCalledOnce();
  });

  it("une version qui attend est proposée, et rien ne se recharge sans accord", async () => {
    const waiting = new Worker();
    container.registration.waiting = waiting;

    await register();

    expect(onUpdate).toHaveBeenCalledOnce();
    container.dispatchEvent(new Event("controllerchange"));
    expect(reload).not.toHaveBeenCalled();
    expect(waiting.postMessage).not.toHaveBeenCalled();

    onUpdate.mock.calls[0]![0]();
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    container.dispatchEvent(new Event("controllerchange"));
    container.dispatchEvent(new Event("controllerchange"));
    expect(reload).toHaveBeenCalledOnce();
  });

  it("une version qui arrive en cours de visite est proposée une fois installée", async () => {
    await register();
    const worker = new Worker();
    container.registration.installing = worker;

    container.registration.dispatchEvent(new Event("updatefound"));
    worker.dispatchEvent(new Event("statechange"));
    expect(onUpdate).not.toHaveBeenCalled();
    worker.state = "installed";
    worker.dispatchEvent(new Event("statechange"));

    expect(onUpdate).toHaveBeenCalledOnce();
  });

  it("la première installation n'est pas une mise à jour", async () => {
    container.controller = null;
    container.registration.waiting = new Worker();
    await register();
    const worker = new Worker();
    worker.state = "installed";
    container.registration.installing = worker;

    container.registration.dispatchEvent(new Event("updatefound"));
    worker.dispatchEvent(new Event("statechange"));

    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("un navigateur qui refuse laisse le site fonctionner", async () => {
    container.register.mockRejectedValue(new Error("navigation privée"));

    await expect(register()).resolves.toBeUndefined();
    await expect(registerServiceWorker({ locale: "fr", onUpdate })).resolves.toBeUndefined();
  });
});
