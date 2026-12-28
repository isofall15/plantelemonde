// Côté navigateur : signale une page vue à notre serveur. Aucun cookie, aucun identifiant.

import { VISIT_DAY_KEY, VISIT_ENDPOINT, VISIT_SESSION_KEY } from "@/constants/visits";

/** Espace personnel et administration : jamais signalés. */
const PRIVATE = /^\/[a-z]{2}\/(admin|dashboard)(\/|$)/;

/** La personne a demandé à son navigateur de ne pas être suivie. */
function refusesTracking(): boolean {
  const { doNotTrack, globalPrivacyControl } = navigator as Navigator & { globalPrivacyControl?: boolean };
  return doNotTrack === "1" || globalPrivacyControl === true;
}

/** Première page de la visite ? Première visite du jour sur cet appareil ? */
function remember(today: string): { visit: boolean; visitor: boolean } {
  try {
    const visit = sessionStorage.getItem(VISIT_SESSION_KEY) === null;
    const visitor = localStorage.getItem(VISIT_DAY_KEY) !== today;
    sessionStorage.setItem(VISIT_SESSION_KEY, "1");
    localStorage.setItem(VISIT_DAY_KEY, today);
    return { visit, visitor };
  } catch {
    // Mémoire refusée : la page est comptée, sans ouvrir de visite.
    return { visit: false, visitor: false };
  }
}

function hostOf(address: string): string {
  try {
    return new URL(address).hostname;
  } catch {
    return "";
  }
}

export function sendVisit(pathname: string): void {
  if (PRIVATE.test(pathname) || refusesTracking()) return;
  const { visit, visitor } = remember(new Date().toISOString().slice(0, 10));
  void fetch(VISIT_ENDPOINT, {
    method: "POST",
    keepalive: true,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ path: pathname, visit, visitor, from: visit ? hostOf(document.referrer) : "" }),
  })
    // Un refus (429) a un contenu : tant qu'il n'est pas lu, le navigateur garde la requête ouverte.
    .then((response) => response.arrayBuffer())
    .catch(() => undefined);
}
