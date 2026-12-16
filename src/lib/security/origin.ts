/**
 * La requête vient-elle d'une page de ce site ? Contre le CSRF, pour tout ce qui modifie des
 * données. Un navigateur envoie toujours `Origin` avec ces requêtes : son absence vaut refus.
 */
export function isSameOrigin(headers: Headers): boolean {
  const origin = headers.get("origin");
  const host = headers.get("host");
  if (!origin || !host) return false;

  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    // Dont « null », envoyé par une iframe isolée ou un fichier local.
    return false;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return false;
  if (url.host !== host.toLowerCase()) return false;

  // Quand le navigateur dit lui-même d'où part la requête, les deux sources doivent s'accorder.
  const site = headers.get("sec-fetch-site");
  return site === null || site === "same-origin";
}
