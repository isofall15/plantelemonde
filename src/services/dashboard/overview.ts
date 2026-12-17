import "server-only";

import { dashboardLimits } from "@/constants/limits";
import type { Locale } from "@/i18n/locales";
import { createServerSupabase } from "@/lib/supabase/server";
import { plantationStatuses, type PlantationStatus } from "@/lib/validations/plantation";
import { fromDatabase } from "@/services/plantations/errors";

import { listModerationNotifications, type NotificationSummary } from "./notifications";
import { listPlantationSummaries, type PlantationSummary } from "./plantations";

export type StatusCounts = Record<PlantationStatus, number>;

export type Overview = {
  firstName: string | null;
  counts: StatusCounts;
  latest: PlantationSummary[];
  notifications: NotificationSummary;
};

/** Combien d'arbres cette personne a dans chaque état. Compté en base, sans lire les lignes. */
async function countByStatus(userId: string): Promise<StatusCounts> {
  const supabase = await createServerSupabase();
  const counted = await Promise.all(
    plantationStatuses.map(async (status) => {
      // Le filtre sur l'auteur s'ajoute à la RLS, qui laisse l'équipe de modération tout lire.
      const { count, error } = await supabase
        .from("plantations")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("status", status);
      if (error) throw fromDatabase(error);
      return [status, count ?? 0] as const;
    }),
  );
  return Object.fromEntries(counted) as StatusCounts;
}

async function firstNameOf(userId: string): Promise<string | null> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.from("profiles").select("first_name").eq("id", userId).maybeSingle();
  if (error) throw fromDatabase(error);
  return data?.first_name ?? null;
}

/** Tout ce que la vue d'ensemble de l'espace personnel affiche. */
export async function getOverview(userId: string, locale: Locale): Promise<Overview> {
  const [firstName, counts, latest, notifications] = await Promise.all([
    firstNameOf(userId),
    countByStatus(userId),
    listPlantationSummaries(userId, {}, locale, dashboardLimits.latestPlantations),
    listModerationNotifications(userId),
  ]);

  return { firstName, counts, latest: latest.items, notifications };
}
