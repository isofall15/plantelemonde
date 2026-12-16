import { withApi } from "@/lib/security/api-handler";
import { moderationSchema, plantationParamsSchema } from "@/lib/validations/plantation";
import { moderatePlantation } from "@/services/plantations/moderation";

export const dynamic = "force-dynamic";

export const POST = withApi(
  {
    route: "POST /api/plantations/[id]/moderation",
    schema: { params: plantationParamsSchema, body: moderationSchema },
  },
  async ({ user, request, params, body }) => ({
    data: await moderatePlantation(params.id, body, { actor: user, headers: request.headers }),
  }),
);
