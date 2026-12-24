import { withApi } from "@/lib/security/api-handler";
import { shopParamsSchema } from "@/lib/validations/shop";
import { closeShop } from "@/services/shops/manage";

export const dynamic = "force-dynamic";

export const POST = withApi(
  { route: "POST /api/shops/[id]/close", schema: { params: shopParamsSchema } },
  async ({ user, params, request }) => {
    await closeShop(user, params.id, request.headers);
    return { data: null };
  },
);
