import { withApi } from "@/lib/security/api-handler";
import { confirmKeySchema } from "@/lib/validations/messaging";
import { confirmKey } from "@/services/messaging/keys";

export const dynamic = "force-dynamic";

export const POST = withApi(
  { route: "POST /api/messaging/key/confirm", schema: { body: confirmKeySchema } },
  async ({ user, body }) => {
    await confirmKey(user, body.key_id);
    return { data: null };
  },
);
