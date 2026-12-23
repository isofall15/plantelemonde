import { withApi } from "@/lib/security/api-handler";
import { conversationParamsSchema } from "@/lib/validations/messaging";
import { viewConversation } from "@/services/messaging/conversations";

export const dynamic = "force-dynamic";

export const GET = withApi(
  { route: "GET /api/conversations/[id]/keys", schema: { params: conversationParamsSchema } },
  async ({ params }) => ({ data: (await viewConversation(params.id)).keys }),
);
