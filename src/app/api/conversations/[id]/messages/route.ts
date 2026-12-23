import { withApi } from "@/lib/security/api-handler";
import { conversationParamsSchema, sendMessageSchema } from "@/lib/validations/messaging";
import { sendMessage } from "@/services/messaging/messages";

export const dynamic = "force-dynamic";

export const POST = withApi(
  {
    route: "POST /api/conversations/[id]/messages",
    schema: { params: conversationParamsSchema, body: sendMessageSchema },
  },
  async ({ user, params, body }) => ({ data: await sendMessage(user, params.id, body), status: 201 }),
);
