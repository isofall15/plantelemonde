import { withApi } from "@/lib/security/api-handler";
import { messagingKeySchema } from "@/lib/validations/messaging";
import { readOwnKey, saveKey } from "@/services/messaging/keys";

export const dynamic = "force-dynamic";

export const GET = withApi({ route: "GET /api/messaging/key" }, async ({ user }) => ({
  data: await readOwnKey(user),
}));

export const POST = withApi(
  { route: "POST /api/messaging/key", schema: { body: messagingKeySchema } },
  async ({ user, body, request }) => {
    await saveKey(user, body, request.headers);
    return { data: null, status: 201 };
  },
);
