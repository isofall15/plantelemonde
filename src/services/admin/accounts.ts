import "server-only";

import type { AuditAction } from "@/constants/audit";
import { revalidateTag } from "next/cache";
import { z } from "zod";

import { cacheTags } from "@/constants/cache-tags";
import { adminLimits } from "@/constants/limits";
import type { Locale } from "@/i18n/locales";
import type { CurrentUser } from "@/lib/auth/current-user";
import { recordAudit } from "@/lib/security/audit";
import { AppError } from "@/lib/security/errors";
import { logger } from "@/lib/security/logger";
import type { AppRole } from "@/lib/security/route-policy";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import type { AccountSearch, AccountStatusInput, AssignableRole, RoleChangeInput } from "@/lib/validations/admin";
import { assignableRoles } from "@/lib/validations/admin";
import { afterCursor, decodeCursor, encodeCursor, type Cursor } from "@/services/plantations/cursor";
import { fromDatabase } from "@/services/plantations/errors";
import { namesFor } from "@/services/plantations/names";

import { assertAdmin, isSuperadmin } from "./access";
import { fullName } from "./review";

// Les comptes vus par les administrateurs. Statut et rôles s'écrivent avec la session de la
// personne qui agit : les règles ci-dessous sont aussi celles de la RLS et des déclencheurs.

type Client = Awaited<ReturnType<typeof createServerSupabase>>;
type Status = CurrentUser["status"];

/** Une ligne de la liste. Ni adresse e-mail ni rôles : ils se lisent sur la fiche. */
export type AccountItem = {
  id: string;
  name: string | null;
  country: string | null;
  status: Status;
  approvedTrees: number;
  memberSince: string;
};

export type AccountPage = {
  items: AccountItem[];
  /** À remettre dans `suite` pour la page suivante ; `null` sur la dernière. */
  nextCursor: string | null;
};

function cursorOf(search: AccountSearch): Cursor | null {
  if (!search.suite) return null;
  try {
    return decodeCursor(search.suite);
  } catch (error) {
    if (error instanceof AppError && error.code === "VALIDATION_FAILED") return null;
    throw error;
  }
}

/** Les mots d'une recherche par nom, sans rien de ce qui a un sens dans un filtre PostgREST. */
function wordsOf(query: string): string[] {
  return query
    .replace(/[%_*,.:()"'\\]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 4);
}

async function idForEmail(email: string): Promise<string | null> {
  const { data, error } = await createAdminSupabase().rpc("user_id_by_email", { p_email: email });
  if (error) throw fromDatabase(error);
  return data || null;
}

const nobody: AccountPage = { items: [], nextCursor: null };

/**
 * Une page des comptes, des plus récents aux plus anciens. La recherche porte sur le prénom et le
 * nom ; une recherche qui contient « @ » ne rend que le compte portant exactement cette adresse.
 */
export async function listAccounts(
  viewer: CurrentUser,
  search: AccountSearch,
  locale: Locale,
  pageSize: number = adminLimits.pageSize,
): Promise<AccountPage> {
  assertAdmin(viewer);
  const supabase = await createServerSupabase();

  let query = supabase
    .from("profiles")
    .select("id, first_name, last_name, country_code, status, approved_trees_count, created_at");
  if (search.q?.includes("@")) {
    const id = await idForEmail(search.q);
    if (!id) return nobody;
    query = query.eq("id", id);
  } else if (search.q) {
    const words = wordsOf(search.q);
    if (words.length === 0) return nobody;
    for (const word of words) query = query.or(`first_name.ilike.*${word}*,last_name.ilike.*${word}*`);
  }
  const cursor = cursorOf(search);
  if (cursor) query = query.or(afterCursor("created_at", cursor, false));

  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(pageSize + 1);
  if (error) throw fromDatabase(error);

  const page = data.slice(0, pageSize);
  const names = await namesFor(page, locale);
  const last = page.at(-1);
  return {
    items: page.map((row) => ({
      id: row.id,
      name: fullName(row),
      country: row.country_code ? (names.countries.get(row.country_code)?.name ?? row.country_code) : null,
      status: row.status,
      approvedTrees: row.approved_trees_count,
      memberSince: row.created_at,
    })),
    nextCursor: data.length > page.length && last ? encodeCursor([last.created_at, last.id]) : null,
  };
}

async function rolesOf(supabase: Client, id: string): Promise<AppRole[]> {
  const { data, error } = await supabase.from("user_roles").select("role").eq("user_id", id).limit(20);
  if (error) throw fromDatabase(error);
  return data.map((row) => row.role);
}

async function emailOf(id: string): Promise<string | null> {
  const { data, error } = await createAdminSupabase().auth.admin.getUserById(id);
  if (error) {
    logger.error("admin.email_not_read", { error });
    return null;
  }
  return data.user.email ?? null;
}

/** Peut-on suspendre ou réactiver ce compte ? Jamais le sien, jamais un superadministrateur. */
function mayChangeStatus(actor: CurrentUser, id: string, roles: readonly AppRole[]): boolean {
  if (actor.id === id || roles.includes("superadmin")) return false;
  return !roles.includes("admin") || isSuperadmin(actor);
}

/** Peut-on donner ou retirer ce rôle à ce compte ? */
function mayChangeRole(actor: CurrentUser, role: AssignableRole, roles: readonly AppRole[]): boolean {
  if (isSuperadmin(actor)) return true;
  return role === "moderator" && !roles.includes("superadmin");
}

export type AccountDetails = {
  id: string;
  name: string | null;
  email: string | null;
  country: string | null;
  city: string | null;
  bio: string | null;
  status: Status;
  approvedTrees: number;
  memberSince: string;
  roles: AppRole[];
  /** C'est le compte de la personne qui regarde. */
  self: boolean;
  canChangeStatus: boolean;
  /** Les rôles que la personne qui regarde peut donner ou retirer ici. */
  manageableRoles: AssignableRole[];
};

/** La fiche de ce compte, adresse e-mail comprise, ou `null` s'il n'existe pas. */
export async function getAccountDetails(
  viewer: CurrentUser,
  id: string,
  locale: Locale,
): Promise<AccountDetails | null> {
  assertAdmin(viewer);
  if (!z.uuid().safeParse(id).success) return null;

  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, first_name, last_name, country_code, city, bio, status, approved_trees_count, created_at")
    .eq("id", id)
    .maybeSingle();
  if (error) throw fromDatabase(error);
  if (!data) return null;

  const [roles, email, names] = await Promise.all([rolesOf(supabase, id), emailOf(id), namesFor([data], locale)]);
  return {
    id,
    name: fullName(data),
    email,
    country: data.country_code ? (names.countries.get(data.country_code)?.name ?? data.country_code) : null,
    city: data.city,
    bio: data.bio,
    status: data.status,
    approvedTrees: data.approved_trees_count,
    memberSince: data.created_at,
    roles,
    self: viewer.id === id,
    canChangeStatus: mayChangeStatus(viewer, id, roles),
    manageableRoles: assignableRoles.filter((role) => mayChangeRole(viewer, role, roles)),
  };
}

async function setStatus(
  actor: CurrentUser,
  input: AccountStatusInput,
  headers: Headers,
  change: { from: Status; to: Status; action: AuditAction },
): Promise<void> {
  assertAdmin(actor);

  const supabase = await createServerSupabase();
  const roles = await rolesOf(supabase, input.id);
  if (!mayChangeStatus(actor, input.id, roles)) throw new AppError("FORBIDDEN");

  // Le statut de départ est dans la condition : de deux décisions simultanées, une seule passe.
  const written = await createAdminSupabase().rpc("set_account_status", {
    p_actor_id: actor.id,
    p_id: input.id,
    p_from: change.from,
    p_to: change.to,
  });
  if (written.error) throw fromDatabase(written.error);
  if (!written.data) {
    const found = await supabase.from("profiles").select("id").eq("id", input.id).maybeSingle();
    if (found.error) throw fromDatabase(found.error);
    throw new AppError(found.data ? "CONFLICT" : "NOT_FOUND");
  }

  await recordAudit({
    action: change.action,
    entity: "user",
    entityId: input.id,
    actorId: actor.id,
    headers,
    metadata: { reason: input.reason },
  });
}

/**
 * Suspend un compte et ferme ses sessions : la personne est déconnectée à sa prochaine action. Ses
 * arbres approuvés restent comptés, sans son nom ni ses photos dans ce que le public lit.
 */
export async function suspendAccount(actor: CurrentUser, input: AccountStatusInput, headers: Headers): Promise<void> {
  await setStatus(actor, input, headers, { from: "active", to: "suspended", action: "account.suspend" });

  revalidateTag(cacheTags.statistics, { expire: 0 });
  revalidateTag(cacheTags.map, { expire: 0 });

  // Le compte est déjà refusé partout : un échec ici laisse des sessions qui n'ouvrent plus rien.
  const { error } = await createAdminSupabase().rpc("close_user_sessions", { p_user_id: input.id });
  if (error) logger.error("admin.sessions_not_closed", { error });
}

export async function reactivateAccount(actor: CurrentUser, input: AccountStatusInput, headers: Headers): Promise<void> {
  await setStatus(actor, input, headers, { from: "suspended", to: "active", action: "account.reactivate" });

  revalidateTag(cacheTags.statistics, "max");
  revalidateTag(cacheTags.map, "max");
}

async function prepareRoleChange(actor: CurrentUser, input: RoleChangeInput) {
  assertAdmin(actor);
  const supabase = await createServerSupabase();
  const roles = await rolesOf(supabase, input.id);
  if (!mayChangeRole(actor, input.role, roles)) throw new AppError("FORBIDDEN");
  return { supabase, roles };
}

export async function grantRole(actor: CurrentUser, input: RoleChangeInput, headers: Headers): Promise<void> {
  const { roles } = await prepareRoleChange(actor, input);
  if (roles.includes(input.role)) throw new AppError("CONFLICT");

  const { error } = await createAdminSupabase().rpc("grant_role", {
    p_actor_id: actor.id,
    p_user_id: input.id,
    p_role: input.role,
  });
  // Clé étrangère : ce compte n'existe pas.
  if (error) throw error.code === "23503" ? new AppError("NOT_FOUND") : fromDatabase(error);

  await recordAudit({
    action: "role.grant",
    entity: "user",
    entityId: input.id,
    actorId: actor.id,
    headers,
    metadata: { role: input.role },
  });
}

async function assertNotLastSuperadmin(supabase: Client): Promise<void> {
  const { data, error } = await supabase.from("user_roles").select("user_id").eq("role", "superadmin").limit(2);
  if (error) throw fromDatabase(error);
  if (data.length < 2) throw new AppError("CONFLICT", { message: "dernier superadministrateur" });
}

export async function revokeRole(actor: CurrentUser, input: RoleChangeInput, headers: Headers): Promise<void> {
  const { supabase, roles } = await prepareRoleChange(actor, input);
  if (input.id === actor.id && input.confirm_self !== true) {
    throw new AppError("VALIDATION_FAILED", { fields: ["confirm_self"] });
  }
  if (!roles.includes(input.role)) throw new AppError("CONFLICT");
  if (input.role === "superadmin") await assertNotLastSuperadmin(supabase);

  const removed = await createAdminSupabase().rpc("revoke_role", {
    p_actor_id: actor.id,
    p_user_id: input.id,
    p_role: input.role,
  });
  if (removed.error) throw fromDatabase(removed.error);
  if (!removed.data) throw new AppError("CONFLICT");

  await recordAudit({
    action: "role.revoke",
    entity: "user",
    entityId: input.id,
    actorId: actor.id,
    headers,
    metadata: { role: input.role },
  });
}
