import { withApi } from "@/lib/security/api-handler";
import { conversationActionSchema, conversationParamsSchema, messagesQuerySchema } from "@/lib/validations/messaging";
import { actOnConversation } from "@/services/messaging/conversations";
import { readThread } from "@/services/messaging/messages";

export const dynamic = "force-dynamic";

export const GET = withApi(
  { route: "GET /api/conversations/[id]", schema: { params: conversationParamsSchema, query: messagesQuerySchema } },
  async ({ user, params, query }) => ({ data: await readThread(user, params.id, query.before) }),
);

export const POST = withApi(
  {
    route: "POST /api/conversations/[id]",
    schema: { params: conversationParamsSchema, body: conversationActionSchema },
  },
  async ({ user, params, body }) => {
    await actOnConversation(user, params.id, body.action);
    return { data: null };
  },
);
