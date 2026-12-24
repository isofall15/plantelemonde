import { plantationLimits } from "@/constants/limits";
import { productLimits } from "@/constants/products";
import { withApi } from "@/lib/security/api-handler";
import { productParamsSchema, productUpdateSchema } from "@/lib/validations/product";
import { deleteProduct, updateProduct } from "@/services/products/manage";

export const dynamic = "force-dynamic";

export const PATCH = withApi(
  {
    route: "PATCH /api/products/[id]",
    schema: { params: productParamsSchema, body: productUpdateSchema },
    upload: { field: "photo", maxBytes: plantationLimits.photoMaxBytes, maxFiles: productLimits.photos, required: false },
  },
  async ({ user, params, body, files, request }) => ({
    data: await updateProduct(user, params.id, body, files, request.headers),
  }),
);

export const DELETE = withApi(
  { route: "DELETE /api/products/[id]", schema: { params: productParamsSchema } },
  async ({ user, params, request }) => {
    await deleteProduct(user, params.id, request.headers);
    return { data: null };
  },
);
