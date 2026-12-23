/**
 * Messagerie privée : limites et rythmes. Les limites d'écriture sont tenues par la base (migration
 * « messagerie ») ; un test compare les deux.
 */
export const messagingLimits = {
  /** Longueur maximale d'un message, en caractères. */
  messageMax: 1000,
  /** Messages qu'une personne peut envoyer par minute, puis par jour. */
  perMinute: 10,
  perDay: 200,
  /** Nouvelles conversations ouvertes par jour. */
  newConversationsPerDay: 10,
  /** Signaleurs différents à partir desquels un compte est mis en pause. */
  muteReporters: 3,
  conversationsPageSize: 20,
  messagesPageSize: 30,
  /** Relecture d'une conversation ouverte quand le temps réel n'est pas disponible, en millisecondes. */
  pollMs: 15_000,
  /** La même en économie de données. */
  saverPollMs: 60_000,
  /** Messages pouvant attendre leur envoi sur l'appareil. */
  maxQueued: 30,
} as const;

export const conversationActions = ["read", "archive", "unarchive", "delete"] as const;
export type ConversationAction = (typeof conversationActions)[number];
