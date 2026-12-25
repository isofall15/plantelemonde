import { z } from "zod";

import { shopLimits } from "@/constants/shops";
import { withApi } from "@/lib/security/api-handler";
import { savePartnerLogo } from "@/services/admin/partners";

export const dynamic = "force-dynamic";

export const PUT = withApi(
  {
    route: "PUT /api/admin/partners/[id]/logo",
    schema: { params: z.object({ id: z.uuid() }), body: z.strictObject({}) },
    upload: { field: "logo", maxBytes: shopLimits.logoMaxBytes, required: true },
  },
  async ({ user, params, file, request }) => {
    await savePartnerLogo(user, params.id, file, request.headers);
    return { data: null };
  },
);
