import { withApi } from "@/lib/security/api-handler";
import { referenceQuerySchema } from "@/lib/validations/plantation";
import { listCountryOptions } from "@/services/plantations/reference-lists";

export const dynamic = "force-dynamic";

export const GET = withApi(
  { route: "GET /api/references/countries", schema: { query: referenceQuerySchema } },
  async ({ query }) => ({ data: await listCountryOptions(query.locale), maxAgeSeconds: 3600 }),
);
