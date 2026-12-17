import "server-only";

import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";

import type { Locale } from "@/i18n/locales";
import { guardsAdministration, recordDeniedAccess } from "@/lib/security/denied";
import { AppError } from "@/lib/security/errors";
import { privateAreas, type AccessRule, type PrivateArea } from "@/lib/security/route-policy";

import type { CurrentUser } from "./current-user";
import { requireRole, requireUser } from "./guards";
import { localizedPath, loginPath } from "./private-paths";

// Le layout et la page d'une même requête appellent la même garde : le refus n'est inscrit qu'une fois.
const recordRefusal = cache((area: PrivateArea) => recordDeniedAccess(area, async () => new Headers(await headers())));

/**
 * Garde d'un layout ou d'une page d'une zone privée. Le proxy a déjà redirigé les visiteurs, mais
 * il ne fait pas foi : chaque layout et chaque page rappelle cette fonction.
 *
 * Visiteur : redirection vers la connexion. Compte suspendu ou rôle insuffisant : page
 * introuvable, qui ne dit pas que la zone existe.
 */
export async function guardPage(area: PrivateArea, locale: Locale): Promise<CurrentUser> {
  const rule: AccessRule = privateAreas[area];
  try {
    return rule.auth === "user" && rule.roles ? await requireRole(rule.roles) : await requireUser();
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    if (error.code === "UNAUTHENTICATED") redirect(loginPath(locale, localizedPath(area, locale)));
    if (error.code === "FORBIDDEN" || error.code === "ACCOUNT_SUSPENDED") {
      if (rule.auth === "user" && guardsAdministration(rule.roles)) await recordRefusal(area);
      notFound();
    }
    throw error;
  }
}
