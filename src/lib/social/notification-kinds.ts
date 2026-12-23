// Les nouvelles que l'application sait écrire : le type enregistré en base, et sa forme à l'écran.
// Les décisions de modération viennent de src/services/plantations/moderation.ts et
// src/services/admin/remove.ts ; le reste, des déclencheurs et fonctions du réseau social et de la
// messagerie.

export const notificationKinds = {
  "plantation.approved": "approved",
  "plantation.rejected": "rejected",
  "plantation.correction_requested": "correction",
  "plantation.removed": "removed",
  "comment.received": "comment",
  "reaction.received": "reaction",
  "report.handled": "reportHandled",
  "moderation.warning": "warning",
  "message.received": "message",
} as const;

export type NotificationType = keyof typeof notificationKinds;
export type NotificationKind = (typeof notificationKinds)[NotificationType];

export const notificationTypes = Object.keys(notificationKinds) as NotificationType[];

/** Émis dans la page quand des nouvelles sont marquées comme lues : la cloche relit son compte. */
export const NOTIFICATIONS_CHANGED = "ptm:notifications-changed";
