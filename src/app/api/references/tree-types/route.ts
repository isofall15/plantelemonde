import { withApi } from "@/lib/security/api-handler";
import { referenceQuerySchema } from "@/lib/validations/plantation";
import { listTreeTypeOptions } from "@/services/plantations/reference-lists";

export const dynamic = "force-dynamic";

export const GET = withApi(
  { route: "GET /api/references/tree-types", schema: { query: referenceQuerySchema } },
  async ({ query }) => ({ data: await listTreeTypeOptions(query.locale), maxAgeSeconds: 3600 }),
);
