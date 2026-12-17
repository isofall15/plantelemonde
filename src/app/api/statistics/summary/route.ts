import { withApi } from "@/lib/security/api-handler";
import { getStatisticsSummary, STATISTICS_MAX_AGE_SECONDS } from "@/services/statistics/read";

export const dynamic = "force-dynamic";

export const GET = withApi({ route: "GET /api/statistics/summary" }, async () => ({
  data: await getStatisticsSummary(),
  sharedCache: { seconds: STATISTICS_MAX_AGE_SECONDS, staleSeconds: 300 },
}));
