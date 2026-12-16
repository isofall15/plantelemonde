import "server-only";

import { AppError } from "@/lib/security/errors";
import { staffRoles, type AppRole } from "@/lib/security/route-policy";

import { getCurrentUser, type CurrentUser } from "./current-user";

/** La personne connectée, si son compte est actif. Sinon : `UNAUTHENTICATED` ou `ACCOUNT_SUSPENDED`. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new AppError("UNAUTHENTICATED");
  if (user.status !== "active") throw new AppError("ACCOUNT_SUSPENDED");
  return user;
}

/**
 * La personne connectée, si elle porte au moins un de ces rôles. Les rôles ne s'impliquent pas :
 * `requireRole(["moderator"])` refuse un administrateur qui n'est pas aussi modérateur.
 */
export async function requireRole(roles: readonly AppRole[]): Promise<CurrentUser> {
  const user = await requireUser();
  if (!roles.some((role) => user.roles.includes(role))) throw new AppError("FORBIDDEN");
  return user;
}

/** Modération et administration : `moderator`, `admin` ou `superadmin`. */
export function requireStaff(): Promise<CurrentUser> {
  return requireRole(staffRoles);
}
