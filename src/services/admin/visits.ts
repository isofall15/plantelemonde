import "server-only";

import { z } from "zod";

import {
  VISIT_RANKING_SIZE,
  visitDevices,
  visitSources,
  type CountedPage,
  type VisitDevice,
  type VisitPeriod,
  type VisitSource,
} from "@/constants/visits";
import type { CurrentUser } from "@/lib/auth/current-user";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { fromDatabase } from "@/services/plantations/errors";

import { assertAdmin } from "./access";

const summarySchema = z.object({
  days: z.array(z.object({ day: z.string(), views: z.number(), visits: z.number(), visitors: z.number() })),
  shares: z.array(z.object({ metric: z.string(), key: z.string(), total: z.number() })),
});

export type VisitDay = { day: string; views: number; visits: number; visitors: number };
export type VisitShare<K extends string = string> = { key: K; total: number };

export type VisitStatistics = {
  totals: { views: number; visits: number; visitors: number };
  /** Un point par jour de la période, les jours sans visite compris. */
  days: VisitDay[];
  pages: VisitShare<CountedPage>[];
  sources: VisitShare<VisitSource>[];
  countries: VisitShare[];
  devices: VisitShare<VisitDevice>[];
};

const DAY = 86_400_000;

/** Les statistiques de visite des `period` derniers jours, aujourd'hui compris. */
export async function getVisitStatistics(
  viewer: CurrentUser,
  period: VisitPeriod,
  now: Date = new Date(),
): Promise<VisitStatistics> {
  assertAdmin(viewer);
  const length = Number(period);
  const calendar = Array.from({ length }, (_, index) =>
    new Date(now.getTime() - (length - 1 - index) * DAY).toISOString().slice(0, 10),
  );

  const { data, error } = await createAdminSupabase().rpc("visit_summary", {
    p_from: calendar[0] as string,
    p_limit: VISIT_RANKING_SIZE,
  });
  if (error) throw fromDatabase(error);
  const summary = summarySchema.parse(data);

  const counted = new Map(summary.days.map((day) => [day.day, day]));
  const days = calendar.map((day) => counted.get(day) ?? { day, views: 0, visits: 0, visitors: 0 });
  const total = (field: "views" | "visits" | "visitors") => days.reduce((sum, day) => sum + day[field], 0);

  // Une clé que le code ne connaît plus est laissée de côté plutôt que montrée sans nom.
  const shares = <K extends string>(metric: string, known?: readonly K[]): VisitShare<K>[] =>
    summary.shares
      .filter((share) => share.metric === metric && (!known || (known as readonly string[]).includes(share.key)))
      .map(({ key, total }) => ({ key: key as K, total }));

  return {
    totals: { views: total("views"), visits: total("visits"), visitors: total("visitors") },
    days,
    pages: shares<CountedPage>("view"),
    sources: shares("source", visitSources),
    countries: shares("country"),
    devices: shares("device", visitDevices),
  };
}
