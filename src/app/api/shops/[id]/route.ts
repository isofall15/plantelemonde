import { shopLimits } from "@/constants/shops";
import { withApi } from "@/lib/security/api-handler";
import { shopFormSchema, shopParamsSchema } from "@/lib/validations/shop";
import { updateShop } from "@/services/shops/manage";

export const dynamic = "force-dynamic";

export const PATCH = withApi(
  {
    route: "PATCH /api/shops/[id]",
    schema: { params: shopParamsSchema, body: shopFormSchema },
    upload: { field: "logo", maxBytes: shopLimits.logoMaxBytes, required: false },
  },
  async ({ user, params, body, file, request }) => ({
    data: await updateShop(user, params.id, body, file, request.headers),
  }),
);
