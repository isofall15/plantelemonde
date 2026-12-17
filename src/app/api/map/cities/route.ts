import { withApi } from "@/lib/security/api-handler";
import { citySearchQuerySchema } from "@/lib/validations/map";
import { mapCache, searchCities } from "@/services/map/read";

export const dynamic = "force-dynamic";

export const GET = withApi(
  { route: "GET /api/map/cities", schema: { query: citySearchQuerySchema } },
  async ({ query }) => ({ data: await searchCities(query.q), sharedCache: mapCache.cities }),
);
