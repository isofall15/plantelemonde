// Installation du Service Worker et mise à jour maîtrisée : une nouvelle version attend que la
// personne le demande, pour ne pas recharger la page pendant qu'elle écrit.

import type { Locale } from "@/i18n/locales";

import { warmCaches } from "./warm";

export type ApplyUpdate = () => void;

export type ServiceWorkerOptions = {
  locale: Locale;
  onUpdate: (apply: ApplyUpdate) => void;
  container?: ServiceWorkerContainer;
  reload?: () => void;
};

export async function registerServiceWorker({
  locale,
  onUpdate,
  container = navigator.serviceWorker,
  reload = () => window.location.reload(),
}: ServiceWorkerOptions): Promise<void> {
  if (!container) return;

  try {
    const firstVisit = !container.controller;
    const registration = await container.register("/sw.js", { scope: "/", updateViaCache: "none" });

    const offer = (worker: ServiceWorker) =>
      onUpdate(() => {
        // Seul l'onglet où l'on a appuyé se recharge.
        container.addEventListener("controllerchange", reload, { once: true });
        worker.postMessage({ type: "SKIP_WAITING" });
      });

    // Sans contrôleur, c'est la première installation : rien à mettre à jour.
    if (registration.waiting && container.controller) offer(registration.waiting);
    registration.addEventListener("updatefound", () => {
      const worker = registration.installing;
      worker?.addEventListener("statechange", () => {
        if (worker.state === "installed" && container.controller) offer(worker);
      });
    });

    const { active } = await container.ready;
    if (active) await warmCaches(active, locale, firstVisit);
  } catch {
    // Navigation privée, réglage du navigateur : le site marche sans Service Worker.
  }
}
