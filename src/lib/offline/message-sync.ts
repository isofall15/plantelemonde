// Envoi des messages en attente, dans l'ordre où ils ont été écrits, au nom de la personne qui les a
// écrits et d'elle seule.

import { sendSealed } from "@/lib/messaging/sealed-send";
import type { SendOutcome } from "@/lib/messaging/send";

import { backoffDelay } from "./backoff";
import { createMessageQueue, type MessageQueue, type QueuedMessage } from "./message-queue";
import { ownerFetch } from "./owner-fetch";

export type MessageSyncDependencies = {
  queue: MessageQueue;
  /** La personne connectée en ce moment. Lève quand on ne peut pas le savoir. */
  account: () => Promise<{ id: string } | null>;
  send: (message: QueuedMessage) => Promise<SendOutcome>;
  now?: () => number;
  random?: () => number;
};

export type MessageSyncReport = { sent: number; retryAt: number | null };

export async function runMessageSync({
  queue,
  account,
  send,
  now = Date.now,
  random,
}: MessageSyncDependencies): Promise<MessageSyncReport> {
  const waiting = (await queue.all()).filter((message) => !message.refused);
  if (waiting.length === 0) return { sent: 0, retryAt: null };
  const soonest = Math.min(...waiting.map((message) => message.nextAttemptAt));
  if (soonest > now()) return { sent: 0, retryAt: soonest };

  let current: { id: string } | null;
  try {
    current = await account();
  } catch {
    return { sent: 0, retryAt: now() + backoffDelay(1, random) };
  }
  // Session fermée : les messages attendent la prochaine connexion.
  if (!current) return { sent: 0, retryAt: null };

  let sent = 0;
  for (const message of waiting.filter((each) => each.userId === current.id)) {
    // L'ordre est respecté : un message qui attend encore son heure retient les suivants.
    if (message.nextAttemptAt > now()) return { sent, retryAt: message.nextAttemptAt };

    const outcome = await send(message);
    switch (outcome.status) {
      case "sent":
        await queue.remove(message.clientId);
        sent += 1;
        break;
      case "refused":
        await queue.put({ ...message, refused: outcome.reason });
        break;
      case "slow": {
        const nextAttemptAt = now() + outcome.retryAfterSeconds * 1000;
        await queue.put({ ...message, nextAttemptAt });
        return { sent, retryAt: nextAttemptAt };
      }
      case "offline": {
        const attempts = message.attempts + 1;
        const nextAttemptAt = now() + backoffDelay(attempts, random);
        await queue.put({ ...message, attempts, nextAttemptAt });
        return { sent, retryAt: nextAttemptAt };
      }
      // Il faut la personne : se reconnecter, ou donner son code de secours. Les messages attendent.
      case "login":
      case "locked":
        return { sent, retryAt: null };
      case "stale":
        return { sent, retryAt: now() + backoffDelay(1, random) };
    }
  }
  return { sent, retryAt: null };
}

/** L'envoi de la file de cet appareil. */
export async function syncMessageQueue(account: () => Promise<{ id: string } | null>): Promise<MessageSyncReport> {
  const queue = createMessageQueue();
  const report = await runMessageSync({
    queue,
    account,
    // Chiffré au moment de partir, avec les clés du moment.
    send: ({ userId, conversationId, clientId, content }) =>
      sendSealed({ userId, conversationId, clientId, content, fetcher: ownerFetch(userId) }),
  });
  // Le Service Worker a pu vider la file sans qu'aucune page ne l'apprenne : on redit le compte.
  await queue.announce();
  return report;
}
