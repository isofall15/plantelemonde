import { withApi } from "@/lib/security/api-handler";
import { commentBodySchema, commentsQuerySchema } from "@/lib/validations/social";
import { addComment, listComments } from "@/services/social/comments";

export const dynamic = "force-dynamic";

export const GET = withApi(
  { route: "GET /api/comments", schema: { query: commentsQuerySchema } },
  async ({ query }) => ({ data: await listComments(query.plantation, query.cursor) }),
);

export const POST = withApi(
  { route: "POST /api/comments", schema: { body: commentBodySchema } },
  async ({ request, user, body }) => ({ data: await addComment(user, body, request.headers), status: 201 }),
);
