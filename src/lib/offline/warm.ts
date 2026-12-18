// Demande au Service Worker de garder dès maintenant ce qui servira sans réseau : la page de la
// première visite, et pour un planteur les listes du formulaire, les chiffres et la galerie.

import { WARM_MESSAGE } from "@/constants/offline";
import type { Locale } from "@/i18n/locales";
import { localizedPath } from "@/lib/auth/private-paths";
import { hasSignedInHint } from "@/lib/auth/session-hint";

import { savesData } from "./network";

const WARMED_KEY = "ptm:warmed";
const ONE_DAY = 24 * 60 * 60 * 1000;

/** Ce que le formulaire et les pages publiques demandent, pour un usage sans réseau. */
export function planterResources(locale: Locale): string[] {
  return [
    `/api/references/tree-types?locale=${locale}`,
    `/api/references/countries?locale=${locale}`,
    localizedPath("/", locale),
    localizedPath("/statistiques", locale),
    localizedPath("/galerie", locale),
  ];
}

/** La page affichée et les fichiers du site qu'elle a chargés avant que le Service Worker ne soit là. */
export function currentPageResources(): string[] {
  const assets = performance
    .getEntriesByType("resource")
    .map((entry) => new URL(entry.name, window.location.href))
    .filter((url) => url.origin === window.location.origin && url.pathname.startsWith("/_next/static/"))
    .map((url) => url.pathname);
  return [window.location.pathname + window.location.search, ...assets];
}

const isKept = async (url: string) => (await caches.match(url, { ignoreVary: true })) !== undefined;

/**
 * Une fois par jour, et jamais en mode économie de données. Dans la journée, on ne redemande que ce
 * qui manque : la date est notée avant que tout soit arrivé, et une coupure peut l'interrompre.
 */
async function duePlanterResources(locale: Locale, now: number): Promise<string[]> {
  if (!hasSignedInHint(document.cookie) || savesData()) return [];
  const resources = planterResources(locale);
  try {
    if (now - Number(window.localStorage.getItem(WARMED_KEY) ?? 0) < ONE_DAY) {
      const kept = await Promise.all(resources.map(isKept));
      return resources.filter((_, index) => !kept[index]);
    }
    window.localStorage.setItem(WARMED_KEY, String(now));
  } catch {
    return [];
  }
  return resources;
}

export async function warmCaches(
  worker: ServiceWorker,
  locale: Locale,
  firstVisit: boolean,
  now = Date.now(),
): Promise<void> {
  const page = firstVisit ? currentPageResources() : [];
  const urls = [...page, ...(await duePlanterResources(locale, now))];
  if (urls.length > 0) worker.postMessage({ type: WARM_MESSAGE, urls });
}
