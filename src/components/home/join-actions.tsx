"use client";

import type { ReactNode } from "react";

import { useAccount } from "@/components/auth/use-account";

/**
 * La page est la même pour tout le monde : le serveur dessine les boutons du visiteur, et le
 * navigateur les remplace par celui de la personne connectée.
 */
export function JoinActions({ visitor, member }: { visitor: ReactNode; member: ReactNode }) {
  return useAccount() ? member : visitor;
}
