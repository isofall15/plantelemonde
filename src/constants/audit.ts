// Les types d'actions du journal d'audit, tous ici : le compilateur refuse un nom inconnu, et
// l'écran du journal filtre sur cette liste. La clé est le nom écrit en base.

export const auditCategories = [
  "access",
  "account",
  "moderation",
  "content",
  "marketplace",
  "finance",
  "settings",
  "export",
] as const;

export type AuditCategory = (typeof auditCategories)[number];

export const auditActions = {
  "admin.login": "access",
  "admin.access_denied": "access",
  "admin.confirm_identity": "access",

  "auth.password.change": "account",
  "auth.password.reset": "account",
  "auth.sessions.revoke": "account",
  "auth.signup.confirmed": "account",
  "auth.signup.password_discarded": "account",
  "profile.update": "account",
  "account.delete": "account",
  "account.suspend": "account",
  "account.reactivate": "account",
  "role.grant": "account",
  "role.revoke": "account",
  "contact.send": "account",
  "messaging.key_created": "account",
  "messaging.key_replaced": "account",

  "plantation.approve": "moderation",
  "plantation.reject": "moderation",
  "plantation.request_correction": "moderation",
  "plantation.flag": "moderation",
  "plantation.remove": "moderation",
  "plantation.delete": "moderation",
  "report.hidden": "moderation",
  "report.removed": "moderation",
  "report.warned": "moderation",
  "report.dismissed": "moderation",
  "report.message_viewed": "moderation",
  "comment.delete": "moderation",
  "comment.hide": "moderation",
  "comment.restore": "moderation",
  "comment.remove": "moderation",
  "gallery.hide": "moderation",
  "gallery.show": "moderation",

  "article.create": "content",
  "article.update": "content",
  "article.delete": "content",
  "team.create": "content",
  "team.update": "content",
  "team.delete": "content",
  "partner.create": "content",
  "partner.update": "content",
  "partner.logo": "content",
  "page.update": "content",
  "category.update": "content",

  "shop.created": "marketplace",
  "shop.updated": "marketplace",
  "shop.closed": "marketplace",
  "shop.suspend": "marketplace",
  "shop.restore": "marketplace",
  "shop.verify": "marketplace",
  "shop.unverify": "marketplace",
  "product.created": "marketplace",
  "product.updated": "marketplace",
  "product.deleted": "marketplace",
  "product.suspend": "marketplace",
  "product.restore": "marketplace",
  "product.reject": "marketplace",

  "donation.created": "finance",
  "donation.succeeded": "finance",
  "donation.failed": "finance",
  "donation.anomaly": "finance",
  "donation.duplicate_payment": "finance",
  "donation.closed_shop": "finance",
  "donation.ignored": "finance",
  "subscription.created": "finance",
  "subscription.succeeded": "finance",
  "subscription.failed": "finance",
  "subscription.anomaly": "finance",
  "subscription.duplicate_payment": "finance",
  "subscription.closed_shop": "finance",
  "subscription.ignored": "finance",
  "payment.unknown_transaction": "finance",
  "refund.record": "finance",

  "setting.update": "settings",

  "export.plantations": "export",
  "export.donations": "export",
  "export.subscriptions": "export",
  "export.transactions": "export",
} as const satisfies Record<string, AuditCategory>;

export type AuditAction = keyof typeof auditActions;

export const auditActionNames = Object.keys(auditActions) as [AuditAction, ...AuditAction[]];
