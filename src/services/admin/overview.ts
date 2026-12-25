import "server-only";

import { z } from "zod";

import type { AuditAction } from "@/constants/audit";
import { adminLimits } from "@/constants/limits";
import type { CurrentUser } from "@/lib/auth/current-user";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import { fromDatabase } from "@/services/plantations/errors";

import { assertStaff, isAdmin } from "./access";
import { fullName } from "./review";

// Ce que la modération voit de l'activité récente : ses décisions. Comptes, contenus, finances et
// réglages restent aux administrateurs.
const staffActivity = [
  "plantation.approve",
  "plantation.reject",
  "plantation.request_correction",
  "plantation.flag",
  "plantation.remove",
  "report.hidden",
  "report.removed",
  "report.warned",
  "report.dismissed",
  "comment.hide",
  "comment.restore",
  "comment.remove",
  "gallery.hide",
  "gallery.show",
  "shop.suspend",
  "shop.restore",
  "product.suspend",
  "product.restore",
  "product.reject",
] as const satisfies readonly AuditAction[];

const adminActivity = [
  ...staffActivity,
  "account.suspend",
  "account.reactivate",
  "role.grant",
  "role.revoke",
  "shop.verify",
  "article.create",
  "article.update",
  "partner.create",
  "page.update",
  "category.update",
  "refund.record",
  "setting.update",
  "export.plantations",
  "export.donations",
  "export.subscriptions",
  "export.transactions",
] as const satisfies readonly AuditAction[];

type Underscored<T extends string> = T extends `${infer Head}.${infer Tail}` ? `${Head}_${Tail}` : T;

/** Une action du journal, nommée comme dans les messages de l'interface : `plantation_approve`. */
export type ActionKind = Underscored<(typeof adminActivity)[number]>;

export type LatestAction = {
  id: number;
  kind: ActionKind;
  at: string;
  /** Le nom de la personne qui a agi, si son compte existe encore. */
  actor: string | null;
};

/** Chiffres d'argent et d'abonnements : réservés aux administrateurs. */
export type BusinessFigures = {
  activeSubscriptions: number;
  donations: number;
  /** Un total par devise, en unités mineures. */
  totals: [currency: string, minor: number][];
};

export type AdminOverview = {
  trees: { pending: number; approved: number; rejected: number; flagged: number };
  users: number;
  planters: number;
  countries: number;
  shops: number;
  business: BusinessFigures | null;
  latest: LatestAction[];
};

const figuresSchema = z.object({
  shops: z.number(),
  active_subscriptions: z.number(),
  donations: z.number(),
  donation_totals: z.record(z.string(), z.number()),
});

// Les chiffres qui ne sont pas déjà tenus par des compteurs sont calculés par la base, puis gardés
// une minute : un tableau de bord rechargé ne les recompte pas.
let cachedFigures: { at: number; value: z.output<typeof figuresSchema> } | null = null;

export function forgetFigures(): void {
  cachedFigures = null;
}

async function figures() {
  if (cachedFigures && Date.now() - cachedFigures.at < adminLimits.figuresSeconds * 1000) return cachedFigures.value;
  const { data, error } = await createAdminSupabase().rpc("admin_figures");
  if (error) throw fromDatabase(error);
  const value = figuresSchema.parse(data);
  cachedFigures = { at: Date.now(), value };
  return value;
}

async function latestActions(viewer: CurrentUser): Promise<LatestAction[]> {
  // Le journal n'est lisible que des administrateurs : la clé Service Role en donne les dernières
  // lignes, et seulement les actions que le rôle de la personne l'autorise à connaître.
  const visible = isAdmin(viewer) ? adminActivity : staffActivity;
  const { data, error } = await createAdminSupabase()
    .from("audit_logs")
    .select("id, actor_id, action, created_at")
    .in("action", visible)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(adminLimits.latestActions);
  if (error) throw fromDatabase(error);

  const ids = [...new Set(data.flatMap((row) => (row.actor_id ? [row.actor_id] : [])))];
  const names = new Map<string, string | null>();
  if (ids.length > 0) {
    const supabase = await createServerSupabase();
    const found = await supabase.from("profiles").select("id, first_name, last_name").in("id", ids).limit(ids.length);
    if (found.error) throw fromDatabase(found.error);
    for (const row of found.data) names.set(row.id, fullName(row));
  }

  return data.map((row) => ({
    id: row.id,
    kind: row.action.replace(".", "_") as ActionKind,
    at: row.created_at,
    actor: (row.actor_id && names.get(row.actor_id)) || null,
  }));
}

/** Les chiffres du tableau de bord. Tous viennent de compteurs tenus à jour par la base. */
export async function getAdminOverview(viewer: CurrentUser): Promise<AdminOverview> {
  assertStaff(viewer);
  const supabase = await createServerSupabase();

  const [moderation, approved, countries, latest, counted] = await Promise.all([
    supabase.from("stats_moderation").select("pending_count, rejected_count, flagged_count, users_count").single(),
    supabase.from("stats_global").select("approved_count, planters_count").single(),
    // Une ligne par pays, deux cent cinquante au plus : ce sont les compteurs qu'on compte.
    supabase.from("stats_by_country").select("country_code", { count: "exact", head: true }).gt("approved_count", 0),
    latestActions(viewer),
    figures(),
  ]);
  if (moderation.error) throw fromDatabase(moderation.error);
  if (approved.error) throw fromDatabase(approved.error);
  if (countries.error) throw fromDatabase(countries.error);

  return {
    trees: {
      pending: moderation.data.pending_count,
      approved: approved.data.approved_count,
      rejected: moderation.data.rejected_count,
      flagged: moderation.data.flagged_count,
    },
    users: moderation.data.users_count,
    planters: approved.data.planters_count,
    countries: countries.count ?? 0,
    shops: counted.shops,
    business: isAdmin(viewer)
      ? {
          activeSubscriptions: counted.active_subscriptions,
          donations: counted.donations,
          totals: Object.entries(counted.donation_totals),
        }
      : null,
    latest,
  };
}
