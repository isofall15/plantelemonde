import { plantationLimits } from "@/constants/limits";
import { withApi } from "@/lib/security/api-handler";
import { plantationParamsSchema, updatePlantationSchema } from "@/lib/validations/plantation";
import { deletePlantation } from "@/services/plantations/delete";
import { getOwnPlantation } from "@/services/plantations/get";
import { updatePlantation } from "@/services/plantations/update";

export const dynamic = "force-dynamic";

export const GET = withApi(
  { route: "GET /api/plantations/[id]", schema: { params: plantationParamsSchema } },
  async ({ user, params }) => ({ data: await getOwnPlantation(user.id, params.id) }),
);

export const PATCH = withApi(
  {
    route: "PATCH /api/plantations/[id]",
    schema: { params: plantationParamsSchema, body: updatePlantationSchema },
    upload: { field: "photo", maxBytes: plantationLimits.photoMaxBytes, required: false },
  },
  async ({ user, params, body, file }) => ({ data: await updatePlantation(user.id, params.id, body, file) }),
);

export const DELETE = withApi(
  {
    route: "DELETE /api/plantations/[id]",
    schema: { params: plantationParamsSchema },
    audit: { action: "plantation.delete", entity: "plantation" },
  },
  async ({ user, params }) => {
    await deletePlantation(user.id, params.id);
    return { data: null, entityId: params.id };
  },
);
