import { shopLimits } from "@/constants/shops";
import { withApi } from "@/lib/security/api-handler";
import { shopFormSchema } from "@/lib/validations/shop";
import { createShop } from "@/services/shops/manage";

export const dynamic = "force-dynamic";

export const POST = withApi(
  {
    route: "POST /api/shops",
    schema: { body: shopFormSchema },
    upload: { field: "logo", maxBytes: shopLimits.logoMaxBytes, required: false },
  },
  async ({ user, body, file, request }) => ({ data: await createShop(user, body, file, request.headers), status: 201 }),
);
