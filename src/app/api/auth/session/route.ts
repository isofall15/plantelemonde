import { withApi } from "@/lib/security/api-handler";
import { readAccountSummary } from "@/services/auth/session";

export const dynamic = "force-dynamic";

export const GET = withApi({ route: "GET /api/auth/session" }, async () => ({ data: await readAccountSummary() }));
