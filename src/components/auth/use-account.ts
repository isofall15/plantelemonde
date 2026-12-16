"use client";

import { useSyncExternalStore } from "react";

import { hasSignedInHint, SIGNED_IN_COOKIE } from "@/lib/auth/session-hint";

export type Account = { firstName: string | null };

// Un seul état pour toute la page : l'en-tête et le menu mobile le partagent, et le serveur
// n'est interrogé qu'une fois.
let account: Account | null = null;
let requested = false;
const listeners = new Set<() => void>();

function readAccount(value: unknown): Account | null {
  if (typeof value !== "object" || value === null) return null;
  const firstName = (value as { firstName?: unknown }).firstName;
  return { firstName: typeof firstName === "string" ? firstName : null };
}

async function load() {
  try {
    const response = await fetch("/api/auth/session", { credentials: "same-origin" });
    if (!response.ok) return;

    const body = (await response.json()) as { data?: unknown };
    account = readAccount(body.data);
    // Session expirée ou fermée ailleurs : le témoin n'a plus lieu d'être.
    if (!account) document.cookie = `${SIGNED_IN_COOKIE}=; Max-Age=0; Path=/`;
    for (const listener of listeners) listener();
  } catch {
    // Hors ligne : l'en-tête garde ses liens de visiteur.
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!requested && hasSignedInHint(document.cookie)) {
    requested = true;
    void load();
  }
  return () => {
    listeners.delete(listener);
  };
}

/** La personne connectée, ou `null` : visiteur, ou réponse pas encore arrivée. */
export function useAccount(): Account | null {
  return useSyncExternalStore(
    subscribe,
    () => account,
    () => null,
  );
}
