// Ce que la messagerie montre au navigateur d'une des deux personnes. Rien d'autre ne quitte le serveur.

import type { Sealed } from "./crypto";
import type { Vault } from "./recovery";

export type Correspondent = { id: string; name: string; avatar: string | null };

export type ConversationSummary = {
  id: string;
  other: Correspondent;
  /** `null` : le dernier message a été retiré. */
  lastMessage: {
    /** Chiffré quand `sealed` est là. */
    content: string;
    mine: boolean;
    clientId: string;
    sealed: Sealed | null;
    /** La clé publique de l'autre qui, avec la sienne, ouvre ce message. */
    peerKey: string | null;
  } | null;
  /** Date du dernier message, ISO 8601. */
  lastAt: string;
  /** Messages reçus pas encore lus, comptés jusqu'à 100. */
  unread: number;
};

/** De quoi parle une conversation ouverte depuis la marketplace. */
export type ConversationContext = {
  type: "product" | "shop";
  id: string;
  /** Nom du produit ou de la boutique ; `null` s'il a été retiré. */
  label: string | null;
  /** Sa page est-elle encore ouverte au public ? */
  visible: boolean;
};

export type ConversationPage = { items: ConversationSummary[]; nextCursor: string | null };

/** Les clés en cours : la sienne et celle de la personne d'en face. `null` : pas encore créée. */
export type ConversationKeys = { mine: string | null; other: { id: string; publicKey: string } | null };

export type ConversationView = {
  id: string;
  other: Correspondent & { active: boolean };
  archived: boolean;
  blockedByMe: boolean;
  blockedMe: boolean;
  /** La personne connectée est en pause après des signalements. */
  muted: boolean;
  keys: ConversationKeys;
  /** Les clés publiques des deux personnes, anciennes comprises, par identifiant. */
  publicKeys: Record<string, string>;
};

export type Message = {
  id: string;
  /** L'identifiant choisi par l'appareil : il rapproche un message reçu de celui qui attendait. */
  clientId: string;
  mine: boolean;
  /** Chiffré quand `sealed` est là ; en clair pour un message d'avant le chiffrement. */
  content: string;
  createdAt: string;
  sealed: Sealed | null;
};

export type MessagePage = {
  /** Du plus ancien au plus récent. */
  messages: Message[];
  /** À renvoyer pour les messages plus anciens ; `null` au début de la conversation. */
  olderCursor: string | null;
};

export type Thread = { conversation: ConversationView; page: MessagePage };

/** Sa propre clé, telle que le serveur la garde : la clé privée n'y est que chiffrée. */
export type OwnKey = { keyId: string; publicKey: string; vault: Vault; confirmed: boolean };

/**
 * Pourquoi un envoi ou une ouverture est refusé. `gone` : la personne n'est plus joignable ;
 * `noKey` : elle n'a pas encore activé sa messagerie.
 */
export type MessagingRefusal = "muted" | "blocked" | "gone" | "noKey" | "self" | "closed" | "other";
