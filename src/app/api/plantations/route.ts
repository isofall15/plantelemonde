import { plantationLimits } from "@/constants/limits";
import { withApi } from "@/lib/security/api-handler";
import { createPlantationSchema, listPlantationsQuerySchema } from "@/lib/validations/plantation";
import { createPlantation } from "@/services/plantations/create";
import { listOwnPlantations } from "@/services/plantations/list";

export const dynamic = "force-dynamic";

export const GET = withApi(
  { route: "GET /api/plantations", schema: { query: listPlantationsQuerySchema } },
  async ({ user, query }) => ({ data: await listOwnPlantations(user.id, query) }),
);

export const POST = withApi(
  {
    route: "POST /api/plantations",
    schema: { body: createPlantationSchema },
    upload: { field: "photo", maxBytes: plantationLimits.photoMaxBytes, required: true },
  },
  async ({ user, body, file }) => {
    const { plantation, created } = await createPlantation(user.id, body, file);
    return { data: plantation, status: created ? 201 : 200 };
  },
);
