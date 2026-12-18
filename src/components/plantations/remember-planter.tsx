"use client";

import { useEffect } from "react";

import type { Planter } from "@/services/plantations/planter";

/**
 * Note sur l'appareil qui plante : sans réseau, le formulaire sait ainsi à quel compte garder
 * l'arbre. Ne montre rien.
 */
export function RememberPlanter({ userId, planter }: { userId: string; planter: Planter }) {
  const { name, countryCode } = planter;

  useEffect(() => {
    void import("@/lib/offline/identity")
      .then(({ rememberIdentity }) => rememberIdentity(userId, { name, countryCode }))
      // Base locale refusée : le formulaire marchera avec le réseau seulement.
      .catch(() => null);
  }, [userId, name, countryCode]);

  return null;
}
