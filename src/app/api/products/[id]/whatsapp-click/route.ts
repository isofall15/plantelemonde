import { withApi } from "@/lib/security/api-handler";
import { productParamsSchema } from "@/lib/validations/product";
import { countWhatsappClick } from "@/services/products/manage";

export const dynamic = "force-dynamic";

export const POST = withApi(
  { route: "POST /api/products/[id]/whatsapp-click", schema: { params: productParamsSchema } },
  async ({ params }) => {
    await countWhatsappClick(params.id);
    return { data: null };
  },
);
