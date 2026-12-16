// Attributs des cookies de session, partagés par le client serveur et par le proxy.
// HttpOnly : aucun script de la page ne peut lire les jetons, même en cas de faille XSS.
export function authCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
  };
}

/** Vrai pour un cookie de session Supabase (`sb-<projet>-auth-token`, éventuellement découpé en `.0`, `.1`…). */
export function isAuthCookie(name: string): boolean {
  return /^sb-.+-auth-token(?:\.\d+)?$/.test(name);
}
