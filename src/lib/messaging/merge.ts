// Réunir ce qui est à l'écran et ce que le serveur vient de rendre, sans doublon ni trou.

import type { ConversationSummary, Message, MessagePage } from "./types";

const byDate = (first: Message, second: Message) =>
  first.createdAt === second.createdAt ? first.id.localeCompare(second.id) : first.createdAt.localeCompare(second.createdAt);

/**
 * La dernière page relue, réunie aux messages affichés. `gap` : trop de nouveautés pour raccorder les
 * deux, les messages affichés sont alors remplacés par la page, qu'on peut remonter.
 */
export function mergeMessages(shown: readonly Message[], latest: MessagePage): { messages: Message[]; gap: boolean } {
  const fresh = new Set(latest.messages.map((message) => message.id));
  const gap = latest.olderCursor !== null && shown.length > 0 && !shown.some((message) => fresh.has(message.id));
  if (gap) return { messages: latest.messages, gap };

  const oldest = latest.messages[0];
  const newest = latest.messages.at(-1);
  // Entre le plus ancien et le plus récent de la page, ce que le serveur ne rend plus a été retiré.
  const kept = shown.filter(
    (message) => !fresh.has(message.id) && (!oldest || byDate(message, oldest) < 0 || byDate(message, newest!) > 0),
  );
  return { messages: [...kept, ...latest.messages].sort(byDate), gap };
}

/** La première page relue passe devant les conversations déjà affichées. */
export function mergeConversations(
  shown: readonly ConversationSummary[],
  latest: readonly ConversationSummary[],
): ConversationSummary[] {
  const fresh = new Set(latest.map((conversation) => conversation.id));
  return [...latest, ...shown.filter((conversation) => !fresh.has(conversation.id))].sort((first, second) =>
    second.lastAt.localeCompare(first.lastAt),
  );
}
