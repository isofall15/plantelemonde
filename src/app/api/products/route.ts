import { plantationLimits } from "@/constants/limits";
import { productLimits } from "@/constants/products";
import { withApi } from "@/lib/security/api-handler";
import { productCreateSchema, productQuerySchema } from "@/lib/validations/product";
import { createProduct } from "@/services/products/manage";
import { productCache, readProductPage } from "@/services/products/read";

export const dynamic = "force-dynamic";

export const GET = withApi(
  { route: "GET /api/products", schema: { query: productQuerySchema } },
  async ({ query }) => {
    const { cursor, ...filters } = query;
    return { data: await readProductPage(filters, cursor), sharedCache: productCache };
  },
);

export const POST = withApi(
  {
    route: "POST /api/products",
    schema: { body: productCreateSchema },
    upload: { field: "photo", maxBytes: plantationLimits.photoMaxBytes, maxFiles: productLimits.photos, required: false },
  },
  async ({ user, body, files, request }) => ({
    data: await createProduct(user, body, files, request.headers),
    status: 201,
  }),
);
