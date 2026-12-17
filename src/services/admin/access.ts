import "server-only";

import type { CurrentUser } from "@/lib/auth/current-user";
import { AppError } from "@/lib/security/errors";
import { adminRoles, staffRoles, type AppRole } from "@/lib/security/route-policy";

// Chaque service de l'administration revérifie le rôle, quoi qu'aient déjà fait la page, la route
// ou l'action qui l'appelle.

const holds = (user: CurrentUser, roles: readonly AppRole[]) =>
  user.status === "active" && roles.some((role) => user.roles.includes(role));

export const isStaff = (user: CurrentUser) => holds(user, staffRoles);
export const isAdmin = (user: CurrentUser) => holds(user, adminRoles);
export const isSuperadmin = (user: CurrentUser) => holds(user, ["superadmin"]);

export function assertStaff(user: CurrentUser): void {
  if (!isStaff(user)) throw new AppError("FORBIDDEN");
}

export function assertAdmin(user: CurrentUser): void {
  if (!isAdmin(user)) throw new AppError("FORBIDDEN");
}
