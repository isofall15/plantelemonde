"use server";

import { withAction } from "@/lib/security/action-handler";
import { markAllNotificationsReadSchema, markNotificationReadSchema } from "@/lib/validations/dashboard";

import { markAllNotificationsRead, markNotificationRead } from "./notifications";

export const markNotificationReadAction = withAction(
  { action: "notifications.markRead", schema: markNotificationReadSchema },
  async ({ user, input }) => {
    await markNotificationRead(user.id, input.id);
    return { data: null };
  },
);

export const markAllNotificationsReadAction = withAction(
  { action: "notifications.markAllRead", schema: markAllNotificationsReadSchema },
  async ({ user }) => {
    await markAllNotificationsRead(user.id);
    return { data: null };
  },
);
