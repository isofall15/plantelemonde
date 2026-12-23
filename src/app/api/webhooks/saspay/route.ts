import { getServerEnv } from "@/lib/env.server";
import { verifyWebhookSignature } from "@/lib/payments/verify-signature";
import { withApi } from "@/lib/security/api-handler";
import { webhookEventSchema } from "@/lib/validations/donation";
import { handleWebhook } from "@/services/payments/settle";

export const dynamic = "force-dynamic";

export const POST = withApi(
  {
    route: "POST /api/webhooks/saspay",
    schema: { body: webhookEventSchema },
    verifySignature: (rawBody, headers) => verifyWebhookSignature(rawBody, headers, getServerEnv().SASPAY_WEBHOOK_SECRET),
  },
  async ({ body, request }) => {
    await handleWebhook(body, request.headers);
    return { data: { received: true } };
  },
);
