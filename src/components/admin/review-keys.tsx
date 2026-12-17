"use client";

import { useEffect } from "react";

import { useRouter } from "@/i18n/navigation";

type ReviewKeysProps = {
  previous: string | null;
  next: string | null;
  /** L'état et les filtres de la liste, gardés d'une fiche à l'autre. */
  query: Record<string, string>;
};

// Là, les flèches servent déjà à autre chose : écrire, choisir, déplacer la carte.
const busyElements = "input, textarea, select, [contenteditable], [role=dialog], .leaflet-container";

/** Flèches gauche et droite : déclaration précédente et suivante. N'affiche rien. */
export function ReviewKeys({ previous, next, query }: ReviewKeysProps) {
  const router = useRouter();

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat) return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.target instanceof Element && event.target.closest(busyElements)) return;
      if (document.querySelector("[role=dialog]")) return;

      // En arabe, « la suivante » est à gauche.
      const rtl = document.documentElement.dir === "rtl";
      const [back, forward] = rtl ? ["ArrowRight", "ArrowLeft"] : ["ArrowLeft", "ArrowRight"];
      const id = event.key === forward ? next : event.key === back ? previous : null;
      if (!id) return;

      event.preventDefault();
      router.push({ pathname: "/admin/plantations/[id]", params: { id }, query });
    }

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [previous, next, query, router]);

  return null;
}
