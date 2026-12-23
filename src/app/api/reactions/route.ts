import { withApi } from "@/lib/security/api-handler";
import { reactionBodySchema, reactionsQuerySchema } from "@/lib/validations/social";
import { listOwnReactions, toggleReaction } from "@/services/social/reactions";

export const dynamic = "force-dynamic";

export const GET = withApi(
  { route: "GET /api/reactions", schema: { query: reactionsQuerySchema } },
  async ({ user, query }) => ({ data: await listOwnReactions(user, query.plantation) }),
);

export const POST = withApi(
  { route: "POST /api/reactions", schema: { body: reactionBodySchema } },
  async ({ user, body }) => ({ data: await toggleReaction(user, body.plantation_id, body.type) }),
);
