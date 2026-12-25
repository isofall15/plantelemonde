import { withApi } from "@/lib/security/api-handler";
import { shareCardParamsSchema, shareCardQuerySchema } from "@/lib/validations/share-card";
import { shareCard } from "@/services/seo/share-card";

export const dynamic = "force-dynamic";

export const GET = withApi(
  { route: "GET /api/og/[kind]/[key]", schema: { params: shareCardParamsSchema, query: shareCardQuerySchema } },
  async ({ params, query }) => ({ data: null, response: await shareCard(params.kind, params.key, query.lang) }),
);
