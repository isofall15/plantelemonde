import { withApi } from "@/lib/security/api-handler";
import { conversationsQuerySchema, startConversationSchema } from "@/lib/validations/messaging";
import { listConversations, startConversation } from "@/services/messaging/conversations";

export const dynamic = "force-dynamic";

export const GET = withApi(
  { route: "GET /api/conversations", schema: { query: conversationsQuerySchema } },
  async ({ query }) => ({
    data: await listConversations({ archived: query.archived === "1", cursor: query.cursor }),
  }),
);

export const POST = withApi(
  { route: "POST /api/conversations", schema: { body: startConversationSchema } },
  async ({ user, body }) => ({ data: await startConversation(user, body.recipient_id), status: 201 }),
);
