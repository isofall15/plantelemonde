/**
 * Pays du visiteur d'après Vercel, ou `null`. L'en-tête ne vaut que derrière Vercel, qui l'écrit
 * lui-même : ailleurs, c'est le navigateur qui le choisirait.
 */
export function detectCountry(headers: Headers): string | null {
  if (process.env.VERCEL !== "1") return null;

  const code = headers.get("x-vercel-ip-country")?.trim().toUpperCase();
  return code && /^[A-Z]{2}$/.test(code) ? code : null;
}
