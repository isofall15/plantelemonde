// Ce que le réseau social montre au navigateur. Rien d'autre ne quitte le serveur.

import type { ReactionType } from "@/constants/social";

export type SocialCounts = { comments: number } & Record<ReactionType, number>;

export type CommentItem = {
  id: string;
  content: string;
  /** Date et heure, ISO 8601. */
  createdAt: string;
  author: { id: string; name: string; avatar: string | null };
};

export type CommentPage = {
  items: CommentItem[];
  /** À renvoyer pour la page suivante ; `null` sur la dernière. */
  nextCursor: string | null;
};

export type ReactionState = { active: boolean; counts: SocialCounts };

export type NotificationFeed = {
  unread: number;
  /** Canal Realtime secret de la personne : n'y passe qu'un signal, sans contenu. */
  channel: string;
};

export const totalReactions = (counts: SocialCounts) =>
  counts.encouragement + counts.bravo + counts.seedling + counts.heart;
