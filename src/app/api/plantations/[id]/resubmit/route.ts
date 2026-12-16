import { withApi } from "@/lib/security/api-handler";
import { plantationParamsSchema } from "@/lib/validations/plantation";
import { resubmitPlantation } from "@/services/plantations/resubmit";

export const dynamic = "force-dynamic";

export const POST = withApi(
  { route: "POST /api/plantations/[id]/resubmit", schema: { params: plantationParamsSchema } },
  async ({ user, params }) => ({ data: await resubmitPlantation(user.id, params.id) }),
);
