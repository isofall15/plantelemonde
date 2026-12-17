import { withApi } from "@/lib/security/api-handler";
import { mapTreeParamsSchema } from "@/lib/validations/map";
import { mapCache, readMapTree } from "@/services/map/read";

export const dynamic = "force-dynamic";

export const GET = withApi(
  { route: "GET /api/map/plantations/[id]", schema: { params: mapTreeParamsSchema } },
  async ({ params }) => ({ data: await readMapTree(params.id), sharedCache: mapCache.tree }),
);
