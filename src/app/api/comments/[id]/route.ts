import { withApi } from "@/lib/security/api-handler";
import { commentParamsSchema } from "@/lib/validations/social";
import { deleteComment } from "@/services/social/comments";

export const dynamic = "force-dynamic";

export const DELETE = withApi(
  {
    route: "DELETE /api/comments/[id]",
    schema: { params: commentParamsSchema },
    audit: { action: "comment.delete", entity: "comment" },
  },
  async ({ user, params }) => {
    await deleteComment(user, params.id);
    return { data: null, entityId: params.id };
  },
);
