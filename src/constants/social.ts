/**
 * Réseau social : listes fixes et limites. La base fait respecter les limites d'écriture
 * (migration « réseau social ») ; un test d'intégration compare les deux.
 */

/** Dans l'ordre d'affichage. Ce sont les valeurs du type `reaction_type` de la base. */
export const reactionTypes = ["encouragement", "bravo", "seedling", "heart"] as const;
export type ReactionType = (typeof reactionTypes)[number];

/** Motifs de signalement, chacun avec son pictogramme à l'écran. */
export const reportReasons = ["spam", "insult", "fake", "shocking", "other"] as const;
export type ReportReason = (typeof reportReasons)[number];

/** Ce qui peut être signalé aujourd'hui. Les produits viendront avec leur prompt. */
export const reportTargets = ["plantation", "comment", "profile", "message"] as const;
export type ReportTarget = (typeof reportTargets)[number];

/** Décisions de la modération sur un contenu signalé. */
export const reportActions = ["hidden", "removed", "warned", "dismissed"] as const;
export type ReportAction = (typeof reportActions)[number];

export const socialLimits = {
  /** Longueur maximale d'un commentaire, en caractères. */
  commentMax: 500,
  /** Commentaires par page sur la fiche d'un arbre. */
  commentsPageSize: 10,
  /** Signalements par page dans l'administration. */
  reportsPageSize: 20,
  /** Notifications par page. */
  notificationsPageSize: 15,
  /** Au-delà de tant de commentaires en `suspiciousWindowMinutes`, l'anti-robot est demandé. */
  suspiciousComments: 5,
  suspiciousWindowMinutes: 10,
  /** Relecture des notifications quand le temps réel n'est pas disponible, en millisecondes. */
  pollMs: 120_000,
  /** La même en économie de données. */
  saverPollMs: 600_000,
} as const;
