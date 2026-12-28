"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

import { sendVisit } from "@/lib/visits/beacon";

/** Compte les pages vues (docs/DECISIONS.md, D-140). N'affiche rien. */
export function VisitBeacon() {
  // Le chemin tel qu'il est dans la barre d'adresse, langue comprise.
  const pathname = usePathname();

  useEffect(() => {
    sendVisit(pathname);
  }, [pathname]);

  return null;
}
