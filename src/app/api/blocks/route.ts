import { withApi } from "@/lib/security/api-handler";
import { blockSchema } from "@/lib/validations/messaging";
import { setBlock } from "@/services/messaging/conversations";

export const dynamic = "force-dynamic";

export const POST = withApi(
  { route: "POST /api/blocks", schema: { body: blockSchema } },
  async ({ user, body }) => {
    await setBlock(user, body);
    return { data: null };
  },
);
