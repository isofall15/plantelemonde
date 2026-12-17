import { withApi } from "@/lib/security/api-handler";
import { placeSearchQuerySchema } from "@/lib/validations/map";
import { placesCache, searchPlaces } from "@/services/map/places";

export const dynamic = "force-dynamic";

export const GET = withApi(
  { route: "GET /api/map/places", schema: { query: placeSearchQuerySchema } },
  async ({ query }) => ({ data: await searchPlaces(query.q, query.locale), sharedCache: placesCache }),
);
