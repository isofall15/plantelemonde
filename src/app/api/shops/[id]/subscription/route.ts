import { withApi } from "@/lib/security/api-handler";
import { shopParamsSchema, subscriptionRequestSchema, subscriptionStatusSchema } from "@/lib/validations/shop";
import { startSubscription } from "@/services/subscriptions/checkout";
import { subscriptionPaymentState } from "@/services/subscriptions/status";

export const dynamic = "force-dynamic";

export const POST = withApi(
  {
    route: "POST /api/shops/[id]/subscription",
    schema: { params: shopParamsSchema, body: subscriptionRequestSchema },
  },
  async ({ user, params, body, request }) => ({
    data: await startSubscription(user, params.id, body.locale, request.headers),
    status: 201,
  }),
);

export const GET = withApi(
  {
    route: "GET /api/shops/[id]/subscription",
    schema: { params: shopParamsSchema, query: subscriptionStatusSchema },
  },
  async ({ user, params, query, request }) => ({
    data: await subscriptionPaymentState(user.id, params.id, query.ref, request.headers),
  }),
);
