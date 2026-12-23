import { withApi } from "@/lib/security/api-handler";
import { readNotificationFeed } from "@/services/social/notifications";

export const dynamic = "force-dynamic";

export const GET = withApi({ route: "GET /api/notifications/unread" }, async ({ user }) => ({
  data: await readNotificationFeed(user),
}));
