// L'installation sur l'écran d'accueil. Proposée après une première réussite, jamais imposée ; un
// refus est retenu, même après une déconnexion.

/** Sans le préfixe « ptm » : ce choix concerne le téléphone, la déconnexion ne l'efface pas. */
export const DISMISSED_KEY = "install:dismissed";

export type InstallPromptEvent = Event & {
  prompt(): Promise<unknown>;
  userChoice?: Promise<{ outcome: "accepted" | "dismissed" }>;
};

/** `prompt` : le navigateur sait installer. `ios` : il faut montrer le geste. */
export type InstallState = "prompt" | "ios" | "none";

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

export function subscribeInstall(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** À brancher au chargement : le navigateur ne propose l'installation qu'une fois. */
export function captureInstallPrompt(target: Window = window): () => void {
  const offered = (event: Event) => {
    // Sans cela, le navigateur affiche sa propre bannière, à un moment que personne n'a choisi.
    event.preventDefault();
    deferred = event as InstallPromptEvent;
    emit();
  };
  const installed = () => {
    deferred = null;
    emit();
  };
  target.addEventListener("beforeinstallprompt", offered);
  target.addEventListener("appinstalled", installed);
  return () => {
    target.removeEventListener("beforeinstallprompt", offered);
    target.removeEventListener("appinstalled", installed);
  };
}

function dismissed(): boolean {
  try {
    return window.localStorage.getItem(DISMISSED_KEY) !== null;
  } catch {
    return false;
  }
}

export function isStandalone(): boolean {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    (navigator as { standalone?: boolean }).standalone === true
  );
}

/** Safari sur iPhone et iPad n'a pas de bouton d'installation : un iPad se présente comme un Mac. */
export function isIos({ userAgent, maxTouchPoints }: Pick<Navigator, "userAgent" | "maxTouchPoints">): boolean {
  return /iphone|ipad|ipod/i.test(userAgent) || (/macintosh/i.test(userAgent) && maxTouchPoints > 1);
}

export function installState(): InstallState {
  if (dismissed() || isStandalone()) return "none";
  if (deferred) return "prompt";
  return isIos(navigator) ? "ios" : "none";
}

export async function install(): Promise<void> {
  const event = deferred;
  if (!event) return;
  deferred = null;
  await event.prompt();
  if ((await event.userChoice)?.outcome === "dismissed") dismissInstall();
  else emit();
}

export function dismissInstall(): void {
  try {
    window.localStorage.setItem(DISMISSED_KEY, "1");
  } catch {
    // Stockage refusé : la proposition pourra revenir.
  }
  emit();
}
