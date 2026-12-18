// Envoi de la file, depuis une page ou depuis le Service Worker. Un arbre à la fois, dans l'ordre
// de déclaration, avec une attente qui double entre deux essais : jamais de boucle serrée.

import { MAX_SEND_ATTEMPTS, RETRY_BASE_MS, RETRY_MAX_MS } from "@/constants/offline";

import { announceOutbox } from "./events";
import { createOutbox, type Outbox, type OutboxItem } from "./outbox";
import { ownerFetch } from "./owner-fetch";
import { createApiSubmitter, type SubmitResult } from "./submitter";

/** Attente avant le prochain essai : elle double à chaque échec, avec une part de hasard. */
export function backoffDelay(attempts: number, random: () => number = Math.random): number {
  const ceiling = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** Math.max(0, attempts - 1));
  // Le hasard évite que tous les téléphones d'un village repartent à la même seconde.
  return Math.round(ceiling / 2 + random() * (ceiling / 2));
}

export type Transition = {
  /** L'arbre tel qu'il reste dans la file, ou `null` : envoyé, il en sort. */
  item: OutboxItem | null;
  /** Les suivants échoueraient de la même façon : on s'arrête là. */
  halt: boolean;
};

/** La machine d'états : ce que devient un arbre après un essai d'envoi. */
export function afterSend(item: OutboxItem, result: SubmitResult, now: number, random?: () => number): Transition {
  if (result.status !== "failed") return { item: null, halt: false };

  const failed = { ...item, reason: result.reason, updatedAt: now };
  switch (result.reason) {
    case "unauthenticated":
      return { item: { ...failed, status: "needsLogin" }, halt: true };
    case "suspended":
      return { item: { ...failed, status: "rejected" }, halt: true };
    case "network":
    case "unavailable":
    case "rateLimited": {
      const attempts = item.attempts + 1;
      if (attempts >= MAX_SEND_ATTEMPTS) return { item: { ...failed, attempts, status: "abandoned" }, halt: true };
      const nextAttemptAt = now + backoffDelay(attempts, random);
      return { item: { ...failed, attempts, status: "pending", nextAttemptAt }, halt: true };
    }
    default:
      return { item: { ...failed, status: "rejected" }, halt: false };
  }
}

export type SyncDependencies = {
  outbox: Outbox;
  /** La personne connectée en ce moment, `null` s'il n'y en a pas. Lève quand on ne peut pas le savoir. */
  account: () => Promise<{ id: string } | null>;
  send: (item: OutboxItem) => Promise<SubmitResult>;
  now?: () => number;
  random?: () => number;
};

export type SyncReport = {
  sent: number;
  /** Quand revenir, ou `null` s'il n'y a rien à attendre. */
  retryAt: number | null;
};

const waiting = (item: OutboxItem) =>
  item.status === "pending" || item.status === "sending" || item.status === "needsLogin";

export async function runSync({
  outbox,
  account,
  send,
  now = Date.now,
  random,
}: SyncDependencies): Promise<SyncReport> {
  const candidates = (await outbox.all()).filter(waiting);
  const due = candidates.filter((item) => item.status !== "pending" || item.nextAttemptAt <= now());
  if (due.length === 0) {
    const times = candidates.map((item) => item.nextAttemptAt);
    return { sent: 0, retryAt: times.length > 0 ? Math.min(...times) : null };
  }

  // Une petite requête avant les photos : envoyer 300 Ko pour apprendre que la session est fermée
  // coûterait du forfait pour rien.
  let current: { id: string } | null;
  try {
    current = await account();
  } catch {
    return { sent: 0, retryAt: now() + backoffDelay(1, random) };
  }
  if (!current) {
    for (const item of due) await outbox.put({ ...item, status: "needsLogin", updatedAt: now() });
    return { sent: 0, retryAt: null };
  }

  let sent = 0;
  for (const item of candidates.filter((each) => each.userId === current.id)) {
    // L'ordre est respecté : un arbre qui attend encore son heure retient les suivants.
    if (item.status === "pending" && item.nextAttemptAt > now()) return { sent, retryAt: item.nextAttemptAt };

    const sending: OutboxItem = { ...item, status: "sending", updatedAt: now() };
    await outbox.put(sending);
    const result = await send(sending);
    // Supprimé par la personne pendant l'envoi : il ne doit pas réapparaître.
    if (!(await outbox.get(item.clientId))) continue;

    const { item: next, halt } = afterSend(sending, result, now(), random);
    if (next) await outbox.put(next);
    else {
      await outbox.remove(item.clientId);
      sent += 1;
    }
    if (halt) return { sent, retryAt: next?.status === "pending" ? next.nextAttemptAt : null };
  }
  return { sent, retryAt: null };
}

type Fetch = typeof fetch;

export function createOutboxSender(fetcher?: Fetch) {
  return (item: OutboxItem): Promise<SubmitResult> =>
    createApiSubmitter(ownerFetch(item.userId, fetcher)).submit({
      clientId: item.clientId,
      photo: new Blob([item.photo.bytes], { type: item.photo.type }),
      data: item.data,
    });
}

export async function readSessionAccount(
  fetcher: Fetch = (input, init) => fetch(input, init),
): Promise<{ id: string } | null> {
  const response = await fetcher("/api/auth/session", { credentials: "same-origin", cache: "no-store" });
  if (!response.ok) throw new Error(`session illisible : ${response.status}`);
  const body = (await response.json()) as { data?: { id?: unknown } | null };
  // Un portail Wi-Fi répond 200 sans rien dire de la session.
  if (!("data" in body)) throw new Error("réponse étrangère à l'application");
  return typeof body.data?.id === "string" ? { id: body.data.id } : null;
}

let running: Promise<SyncReport> | null = null;

/** Un seul envoi à la fois, entre les onglets et le Service Worker quand le navigateur le permet. */
function exclusively(run: () => Promise<SyncReport>): Promise<SyncReport> {
  if (navigator.locks) {
    return navigator.locks.request("ptm-sync", { ifAvailable: true }, (lock) =>
      lock ? run() : Promise.resolve({ sent: 0, retryAt: null }),
    );
  }
  running ??= run().finally(() => {
    running = null;
  });
  return running;
}

/** L'envoi de la file de cet appareil. */
export function syncOutbox(): Promise<SyncReport> {
  return exclusively(async () => {
    const outbox = createOutbox();
    const report = await runSync({ outbox, account: () => readSessionAccount(), send: createOutboxSender() });
    // Le Service Worker a pu vider la file sans qu'aucune page ne l'apprenne : on redit le compte.
    announceOutbox((await outbox.all()).length);
    return report;
  });
}
