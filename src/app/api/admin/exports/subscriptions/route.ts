import { withApi } from "@/lib/security/api-handler";
import { exportSchema } from "@/lib/validations/admin-tools";
import { exportCsv } from "@/services/admin/exports";

export const dynamic = "force-dynamic";

export const POST = withApi(
  { route: "POST /api/admin/exports/subscriptions", schema: { body: exportSchema } },
  async ({ user, body, request }) => ({ data: await exportCsv(user, "subscriptions", body, request.headers) }),
);
