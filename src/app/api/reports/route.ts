import { withApi } from "@/lib/security/api-handler";
import { reportBodySchema } from "@/lib/validations/social";
import { fileReport } from "@/services/social/reports";

export const dynamic = "force-dynamic";

export const POST = withApi(
  { route: "POST /api/reports", schema: { body: reportBodySchema } },
  async ({ user, body }) => {
    await fileReport(user, body);
    return { data: null, status: 201 };
  },
);
