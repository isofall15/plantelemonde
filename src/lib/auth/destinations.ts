import type { Locale } from "@/i18n/locales";
import { safeRedirectPath } from "@/lib/security/safe-redirect";

import { localizedPath, matchGuestOnlyPage } from "./private-paths";

/** Où aller une fois connecté : la destination demandée si elle est sûre, sinon l'espace personnel. */
export function destinationAfterAuth(next: string | null | undefined, locale: Locale): string {
  const dashboard = localizedPath("/dashboard", locale);
  const destination = safeRedirectPath(next, dashboard);
  // Revenir à la connexion ou à l'inscription une fois connecté n'aurait pas de sens.
  return matchGuestOnlyPage(destination.split(/[?#]/, 1)[0] ?? "") ? dashboard : destination;
}

type AuthPage =
  | "/connexion"
  | "/verification"
  | "/mot-de-passe-oublie"
  | "/reinitialiser-mot-de-passe";

/** URL d'une page d'authentification, avec ses paramètres. Les valeurs absentes sont omises. */
export function authPagePath(
  page: AuthPage,
  locale: Locale,
  params: {
    email?: string;
    next?: string | undefined;
    etat?: "mot-de-passe-change" | "adresse-confirmee" | "deconnecte-partout" | "compte-supprime";
  },
): string {
  const query = new URLSearchParams();
  if (params.email) query.set("email", params.email);
  if (params.etat) query.set("etat", params.etat);
  const next = safeRedirectPath(params.next, "");
  if (next) query.set("next", next);

  const search = query.toString();
  return search ? `${localizedPath(page, locale)}?${search}` : localizedPath(page, locale);
}
