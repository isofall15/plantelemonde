import { withApi } from "@/lib/security/api-handler";
import { runSubscriptionTasks } from "@/services/subscriptions/tasks";

export const dynamic = "force-dynamic";

export const GET = withApi({ route: "GET /api/cron/subscriptions" }, async () => ({
  data: await runSubscriptionTasks(),
}));
