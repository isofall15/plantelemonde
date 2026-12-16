// Contre la redirection ouverte : une destination reçue de l'extérieur (paramètre `next`) n'est
// suivie que si c'est un chemin de ce site.

const INTERNAL = "http://interne.invalid";
const MAX_LENGTH = 2048;

// Les navigateurs lisent « \ » comme « / » et ignorent tabulations et retours à la ligne :
// `/\evil.com` et `/\t/evil.com` mènent à un autre site.
const forbidden = /[\\\p{Cc}]/u;

function pathPart(value: string): string {
  return value.split(/[?#]/, 1)[0] ?? "";
}

export function safeRedirectPath(value: unknown, fallback = "/"): string {
  if (typeof value !== "string" || value.length > MAX_LENGTH) return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || forbidden.test(value)) return fallback;

  // Même contrôle une fois le chemin décodé, pour `/%2F%2Fevil.com` et `/%5Cevil.com`.
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathPart(value));
  } catch {
    return fallback;
  }
  if (decoded.startsWith("//") || forbidden.test(decoded)) return fallback;

  const url = new URL(value, INTERNAL);
  // Après résolution : `/..//evil.com` devient `//evil.com`.
  if (url.origin !== INTERNAL || url.pathname.startsWith("//")) return fallback;
  // Une réponse d'API n'est pas une destination.
  if (/^\/api(?:\/|$)/i.test(url.pathname)) return fallback;

  return url.pathname + url.search + url.hash;
}
