import { getCurrentUser } from "@/lib/auth/current-user";
import { withApi } from "@/lib/security/api-handler";
import { donationRequestSchema } from "@/lib/validations/donation";
import { createDonation } from "@/services/payments/create";

export const dynamic = "force-dynamic";

export const POST = withApi(
  { route: "POST /api/donations", schema: { body: donationRequestSchema } },
  async ({ body, request }) => {
    const user = await getCurrentUser();
    return { data: await createDonation(body, user?.id ?? null, request.headers), status: 201 };
  },
);
