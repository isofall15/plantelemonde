// Les appels du navigateur à la marketplace.

import type { ProductPage } from "./types";

/** Une page de la liste filtrée ; rejette si le serveur refuse. */
export async function fetchProducts(query: string, cursor: string | null, signal: AbortSignal): Promise<ProductPage> {
  const params = new URLSearchParams(query);
  if (cursor) params.set("cursor", cursor);
  const response = await fetch(`/api/products?${params}`, { signal, headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`liste des produits refusée (${response.status})`);
  return ((await response.json()) as { data: ProductPage }).data;
}

/**
 * Compte un clic vers WhatsApp. `sendBeacon` part même quand la page est quittée aussitôt ; un
 * échec ne gêne personne.
 */
export function reportWhatsappClick(productId: string): void {
  navigator.sendBeacon?.(`/api/products/${productId}/whatsapp-click`);
}
