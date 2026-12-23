// Ce que la messagerie montre au navigateur d'une des deux personnes. Rien d'autre ne quitte le serveur.

export type Correspondent = { id: string; name: string; avatar: string | null };

export type ConversationSummary = {
  id: string;
  other: Correspondent;
  /** `null` : le dernier message a été retiré. */
  lastMessage: { content: string; mine: boolean } | null;
  /** Date du dernier message, ISO 8601. */
  lastAt: string;
  /** Messages reçus pas encore lus, comptés jusqu'à 100. */
  unread: number;
};

export type ConversationPage = { items: ConversationSummary[]; nextCursor: string | null };

export type ConversationView = {
  id: string;
  other: Correspondent & { active: boolean };
  archived: boolean;
  blockedByMe: boolean;
  blockedMe: boolean;
  /** La personne connectée est en pause après des signalements. */
  muted: boolean;
};

export type Message = {
  id: string;
  /** L'identifiant choisi par l'appareil : il rapproche un message reçu de celui qui attendait. */
  clientId: string;
  mine: boolean;
  content: string;
  createdAt: string;
};

export type MessagePage = {
  /** Du plus ancien au plus récent. */
  messages: Message[];
  /** À renvoyer pour les messages plus anciens ; `null` au début de la conversation. */
  olderCursor: string | null;
};

export type Thread = { conversation: ConversationView; page: MessagePage };

/** Pourquoi un envoi ou une ouverture est refusé. `gone` : la personne n'est plus joignable. */
export type MessagingRefusal = "muted" | "blocked" | "repeated" | "gone" | "other";
