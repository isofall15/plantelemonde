import { withApi } from "@/lib/security/api-handler";
import { visitSchema } from "@/lib/validations/visits";
import { recordVisit } from "@/services/visits/record";

export const dynamic = "force-dynamic";

export const POST = withApi(
  { route: "POST /api/visits", schema: { body: visitSchema } },
  async ({ body, request }) => {
    await recordVisit(body, request.headers);
    return { data: null, response: new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } }) };
  },
);
