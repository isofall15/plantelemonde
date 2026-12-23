import { getCurrentUser } from "@/lib/auth/current-user";
import { withApi } from "@/lib/security/api-handler";
import { AppError } from "@/lib/security/errors";
import { donationLookupSchema } from "@/lib/validations/donation";
import { followDonation } from "@/services/payments/read";

export const dynamic = "force-dynamic";

export const GET = withApi(
  { route: "GET /api/donations/status", schema: { query: donationLookupSchema } },
  async ({ query, request }) => {
    const user = await getCurrentUser();
    const donation = await followDonation(
      { txRef: query.ref, token: query.t, userId: user?.id ?? null },
      request.headers,
    );
    if (!donation) throw new AppError("NOT_FOUND");
    return { data: { status: donation.status, receipt: donation.receipt } };
  },
);
