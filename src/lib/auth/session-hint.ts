// Témoin de connexion, lisible par la page. Il ne donne aucun droit et ne contient que « 1 » :
// il évite aux visiteurs d'interroger le serveur pour savoir s'ils sont connectés, les cookies
// de session étant HttpOnly.
export const SIGNED_IN_COOKIE = "ptm_signed_in";

export function hasSignedInHint(cookies: string): boolean {
  return cookies.split(";").some((part) => part.trim() === `${SIGNED_IN_COOKIE}=1`);
}
