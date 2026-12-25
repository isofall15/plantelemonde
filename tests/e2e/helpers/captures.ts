// Consigne du porteur de projet : sur les captures, qui peuvent servir à présenter le site,
// « Kafountine » s'écrit « Diannah ». Le site ne change pas : le texte est réécrit dans la page,
// juste avant la photo (docs/DECISIONS.md, D-134).
import type { Page } from "@playwright/test";

/**
 * S'exécute dans la page : elle ne peut donc rien lire hors d'elle-même. L'adresse
 * « Diannah, Kafountine, … » ne répète pas « Diannah ».
 */
export function diannahInDocument() {
  const rewrite = (text: string) => text.replace(/Diannah,\s*Kafountine/g, "Diannah").replaceAll("Kafountine", "Diannah");

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeValue?.includes("Kafountine")) node.nodeValue = rewrite(node.nodeValue);
  }
  for (const field of document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")) {
    if (field.value.includes("Kafountine")) field.value = rewrite(field.value);
    if (field.placeholder.includes("Kafountine")) field.placeholder = rewrite(field.placeholder);
  }
}

/** À appeler avant chaque `toHaveScreenshot`. */
export const writeDiannah = (page: Page) => page.evaluate(diannahInDocument);
