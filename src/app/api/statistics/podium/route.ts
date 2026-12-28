import { withApi } from "@/lib/security/api-handler";
import { getPodium } from "@/services/profile/public";
import { STATISTICS_MAX_AGE_SECONDS } from "@/services/statistics/read";

export const dynamic = "force-dynamic";

export const GET = withApi({ route: "GET /api/statistics/podium" }, async () => ({
  data: await getPodium(),
  sharedCache: { seconds: STATISTICS_MAX_AGE_SECONDS, staleSeconds: 300 },
}));
