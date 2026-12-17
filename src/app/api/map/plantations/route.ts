import { withApi } from "@/lib/security/api-handler";
import { mapViewQuerySchema } from "@/lib/validations/map";
import { mapCache, readMapView } from "@/services/map/read";

export const dynamic = "force-dynamic";

export const GET = withApi(
  { route: "GET /api/map/plantations", schema: { query: mapViewQuerySchema } },
  async ({ query }) => ({ data: await readMapView(query), sharedCache: mapCache.view }),
);
