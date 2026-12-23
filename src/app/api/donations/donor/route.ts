import { withApi } from "@/lib/security/api-handler";
import { readDonorPrefill } from "@/services/payments/read";

export const dynamic = "force-dynamic";

export const GET = withApi({ route: "GET /api/donations/donor" }, async () => ({ data: await readDonorPrefill() }));
