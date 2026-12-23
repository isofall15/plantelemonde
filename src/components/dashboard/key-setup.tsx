"use client";

import { useEffect } from "react";

import { useAccount } from "@/components/auth/use-account";

/**
 * Crée la clé de messagerie à la première visite de l'espace personnel, sans rien demander : les
 * autres peuvent alors écrire. Le code de secours est montré à l'ouverture des messages.
 */
export function KeySetup() {
  const userId = useAccount()?.id;

  useEffect(() => {
    if (userId) void import("@/lib/messaging/key-session").then(({ ensureKey }) => ensureKey(userId));
  }, [userId]);

  return null;
}
