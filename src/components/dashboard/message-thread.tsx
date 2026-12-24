"use client";

import { ArrowLeft, Clock } from "lucide-react";
import { useTranslations } from "next-intl";
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { Alert } from "@/components/ui/alert";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useLiveRefresh } from "@/hooks/use-live-refresh";
import { useMessageKey } from "@/hooks/use-message-key";
import { useOpenedMessages } from "@/hooks/use-opened-messages";
import { useQueuedMessages } from "@/hooks/use-queued-messages";
import { Link } from "@/i18n/navigation";
import { mergeMessages } from "@/lib/messaging/merge";
import type { Sealable } from "@/lib/messaging/open";
import type { Message, MessagingRefusal, Thread } from "@/lib/messaging/types";
import { newClientId } from "@/lib/offline/client-id";
import { createMessageQueue } from "@/lib/offline/message-queue";
import { scheduleBackgroundSync } from "@/lib/offline/offline-submitter";
import { ownerFetch } from "@/lib/offline/owner-fetch";
import { socialRequest } from "@/lib/social/client";
import { NOTIFICATIONS_CHANGED } from "@/lib/social/notification-kinds";

import { EncryptionNotice } from "./encryption-notice";
import { KeyPrompt } from "./key-prompt";
import { MessageInput } from "./message-input";
import { MessageList } from "./message-list";
import { ThreadActions, type ThreadAction } from "./thread-actions";

const ReportDialog = lazy(() =>
  import("@/components/plantations/report-dialog").then((module) => ({ default: module.ReportDialog })),
);

type Failure = {
  reason: MessagingRefusal | "network" | "queueFull" | "daily" | "login" | "slow" | "locked";
  minutes?: number;
};

/** Distance au bas de la page sous laquelle un nouveau message fait défiler jusqu'à lui. */
const FOLLOW_UNDER = 320;

type MessageThreadProps = {
  initial: Thread;
  /** La personne connectée : les messages en attente lui appartiennent. */
  userId: string;
  /** De quoi l'on parle, quand la conversation vient de la marketplace. */
  subject?: ReactNode;
};

export function MessageThread({ initial, userId, subject }: MessageThreadProps) {
  const t = useTranslations("messaging");
  const id = initial.conversation.id;
  const address = `/api/conversations/${id}`;

  const [conversation, setConversation] = useState(initial.conversation);
  const [messages, setMessages] = useState(initial.page.messages);
  const [olderCursor, setOlderCursor] = useState(initial.page.olderCursor);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [actionFailed, setActionFailed] = useState(false);
  const [notice, setNotice] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [reported, setReported] = useState<{ id: string; key: string | null } | null>(null);
  const [keyChanged, setKeyChanged] = useState(false);

  const name = conversation.other.name || t("anonymous");
  const end = useRef<HTMLDivElement>(null);
  const shown = useRef(initial.page.messages);
  // Un message arrivé pendant que la page était cachée reste non lu jusqu'à son retour.
  const unseen = useRef(false);
  const keepPlace = useRef<number | null>(null);

  // La clé de l'appareil, et les textes ouverts avec elle.
  const { key, refresh: readKey } = useMessageKey(userId);
  const keyId = key?.status === "ready" ? key.keyId : "";
  const otherId = conversation.other.id;
  const sealable = useCallback(
    (message: Message, publicKeys: Record<string, string>): Sealable => ({
      ...message,
      conversationId: id,
      userId,
      otherId,
      peerKey: message.sealed && publicKeys[message.mine ? message.sealed.recipientKey : message.sealed.senderKey],
    }),
    [id, userId, otherId],
  );
  const toOpen = useMemo(
    () => messages.map((message) => sealable(message, conversation.publicKeys)),
    [messages, conversation.publicKeys, sealable],
  );
  const texts = useOpenedMessages(toOpen, keyId);

  const markRead = useCallback(async () => {
    unseen.current = false;
    const result = await socialRequest<null>(address, { method: "POST", body: { action: "read" } });
    // La cloche de l'en-tête relit son compte.
    if (result.ok) window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
  }, [address]);

  const show = useCallback((next: Message[]) => {
    shown.current = next;
    setMessages(next);
  }, []);

  const refresh = useCallback(() => {
    void socialRequest<Thread>(address).then((result) => {
      if (!result.ok) return;
      setConversation(result.data.conversation);
      const known = new Set(shown.current.map((message) => message.id));
      const arrived = result.data.page.messages.filter((message) => !message.mine && !known.has(message.id));
      const merged = mergeMessages(shown.current, result.data.page);
      show(merged.messages);
      if (merged.gap) setOlderCursor(result.data.page.olderCursor);

      const last = arrived.at(-1);
      if (last) {
        // Le lecteur d'écran dit le texte ouvert, jamais le texte chiffré.
        void import("@/lib/messaging/open")
          .then(({ openForViewer }) => openForViewer(sealable(last, result.data.conversation.publicKeys)))
          .then(({ text }) => {
            if (text) setAnnouncement(t("thread.announce", { name, content: text }));
          });
        unseen.current = true;
      }
      if (unseen.current && document.visibilityState === "visible") void markRead();
    });
  }, [address, markRead, name, sealable, show, t]);
  useLiveRefresh(refresh);
  // Plus rien n'attend : la mention « gardé sur le téléphone » s'efface.
  const delivered = useCallback(() => setNotice(false), []);
  const queued = useQueuedMessages({ userId, conversationId: id, onLeft: refresh, onIdle: delivered });

  useEffect(() => {
    void markRead();
  }, [markRead]);

  // La clé vient d'être créée ou retrouvée : la conversation est relue avec elle.
  useEffect(() => {
    if (keyId) refresh();
  }, [keyId, refresh]);

  // La clé d'en face n'est plus la même : on le dit, au cas où quelqu'un se serait glissé entre deux.
  const otherKey = conversation.keys.other?.id;
  useEffect(() => {
    if (!otherKey) return;
    void import("@/lib/messaging/key-store")
      .then(({ createKeyStore }) => createKeyStore().peerKeyChanged(userId, otherId, otherKey))
      .then((changed) => changed && setKeyChanged(true))
      .catch(() => {});
  }, [userId, otherId, otherKey]);

  // En remontant, la personne garde sous les yeux le message qu'elle lisait.
  useLayoutEffect(() => {
    if (keepPlace.current === null) return;
    window.scrollBy(0, document.documentElement.scrollHeight - keepPlace.current);
    keepPlace.current = null;
  }, [messages]);

  // À l'ouverture, puis quand un message arrive en bas et que la personne y est : on le montre.
  const lastId = queued.at(-1)?.clientId ?? messages.at(-1)?.id;
  const opened = useRef(false);
  useEffect(() => {
    const below = document.documentElement.scrollHeight - window.scrollY - window.innerHeight;
    if (!opened.current || below < FOLLOW_UNDER) end.current?.scrollIntoView({ block: "end" });
    opened.current = true;
  }, [lastId]);

  async function older() {
    setLoadingOlder(true);
    setActionFailed(false);
    const result = await socialRequest<Thread>(`${address}?before=${olderCursor}`);
    setLoadingOlder(false);
    if (!result.ok) return setActionFailed(true);
    const known = new Set(shown.current.map((message) => message.id));
    keepPlace.current = document.documentElement.scrollHeight;
    show([...result.data.page.messages.filter((message) => !known.has(message.id)), ...shown.current]);
    setOlderCursor(result.data.page.olderCursor);
  }

  async function keep(clientId: string, content: string): Promise<boolean> {
    try {
      const added = await createMessageQueue().add({ clientId, userId, conversationId: id, content });
      if (added === "full") {
        setFailure({ reason: "queueFull" });
        return false;
      }
    } catch {
      // Base locale refusée : le texte reste dans le champ.
      setFailure({ reason: "network" });
      return false;
    }
    setNotice(true);
    void scheduleBackgroundSync();
    return true;
  }

  async function send(content: string): Promise<boolean> {
    setFailure(null);
    setNotice(false);
    const clientId = newClientId();
    // Des messages attendent déjà : celui-ci prend son tour derrière eux.
    const direct = navigator.onLine && queued.every((item) => item.refused);
    const outcome = direct
      ? await import("@/lib/messaging/sealed-send").then(({ sendSealed }) =>
          sendSealed({ userId, conversationId: id, clientId, content, fetcher: ownerFetch(userId) }),
        )
      : ({ status: "offline" } as const);

    switch (outcome.status) {
      case "sent":
        show([...shown.current.filter((message) => message.id !== outcome.message.id), outcome.message]);
        return true;
      case "offline":
        return keep(clientId, content);
      case "slow":
        setFailure(
          outcome.daily
            ? { reason: "daily" }
            : { reason: "slow", minutes: Math.max(1, Math.ceil(outcome.retryAfterSeconds / 60)) },
        );
        return false;
      case "login":
        setFailure({ reason: "login" });
        return false;
      case "locked":
        setFailure({ reason: "locked" });
        readKey();
        return false;
      case "stale":
        setFailure({ reason: "other" });
        refresh();
        return false;
      case "refused":
        setFailure({ reason: outcome.reason });
        // Un blocage ou une mise en pause change ce que l'écran propose.
        refresh();
        return false;
    }
  }

  async function act(action: ThreadAction): Promise<boolean> {
    setActionFailed(false);
    const result =
      action === "block" || action === "unblock"
        ? await socialRequest<null>("/api/blocks", {
            method: "POST",
            body: { user_id: conversation.other.id, blocked: action === "block" },
          })
        : await socialRequest<null>(address, { method: "POST", body: { action } });
    if (!result.ok) {
      setActionFailed(true);
      return false;
    }
    // Rangée ou effacée : retour à la liste, chargée à neuf.
    if (action === "archive" || action === "delete") {
      window.location.assign(window.location.pathname.replace(/\/[^/]+$/, ""));
    } else refresh();
    return true;
  }

  const closed = !conversation.other.active
    ? t("thread.inactive")
    : conversation.blockedByMe
      ? t("thread.blockedByMe")
      : conversation.blockedMe
        ? t("thread.blockedMe")
        : conversation.muted
          ? t("thread.muted")
          : !conversation.keys.other
            ? t("thread.noKey")
            : key?.status === "locked"
              ? t("errors.locked")
              : null;

  return (
    <div className="flex flex-1 flex-col gap-4">
      {/* Le nom reste sous les yeux : il se range sous l'en-tête du site, plus haut sur grand écran. */}
      <div className="sticky top-[calc(4rem+env(safe-area-inset-top))] z-10 -mx-4 flex flex-wrap items-center gap-3 border-b border-border bg-surface px-4 py-2 md:mx-0 md:px-3 lg:top-[calc(7rem+env(safe-area-inset-top))]" data-thread-header>
        <Link
          href="/dashboard/messages"
          prefetch={false}
          aria-label={t("title")}
          className="inline-flex size-12 shrink-0 items-center justify-center rounded-md hover:bg-primary-soft"
        >
          <ArrowLeft aria-hidden className="size-7 rtl:rotate-180" />
        </Link>
        <span aria-hidden className="shrink-0">
          <Avatar name={name} {...(conversation.other.avatar ? { src: conversation.other.avatar } : {})} size={48} />
        </span>
        <h1 className="line-clamp-2 min-w-0 flex-1 text-h3 break-words">
          <span className="sr-only">{t("thread.title", { name })}</span>
          <span aria-hidden>{name}</span>
        </h1>
        <ThreadActions conversation={conversation} onAction={act} />
        {subject}
      </div>

      <KeyPrompt userId={userId} state={key} onUnlocked={readKey} />
      <EncryptionNotice />
      {keyChanged && <Alert variant="warning" title={t("encryption.keyChanged", { name })} />}
      {messages.some((message) => !message.sealed) && (
        <p className="text-caption text-gray" data-legacy-notice>
          {t("encryption.legacy")}
        </p>
      )}

      {olderCursor && (
        <Button variant="ghost" loading={loadingOlder} onClick={() => void older()} className="self-center" data-older>
          {t("thread.older")}
        </Button>
      )}

      {messages.length === 0 && queued.length === 0 && (
        <p className="m-auto max-w-none py-8 text-center text-body text-gray">{t("thread.empty")}</p>
      )}

      <MessageList
        name={name}
        messages={messages}
        opened={texts}
        queued={queued}
        onReport={(messageId) => setReported({ id: messageId, key: texts.get(messageId)?.key ?? null })}
      />

      {/* Les messages qui arrivent sont dits à voix haute par les lecteurs d'écran. */}
      <p aria-live="polite" className="sr-only" data-announcement>
        {announcement}
      </p>
      <div ref={end} className="scroll-mb-48" />

      {/* Au-dessus de la barre de navigation du téléphone, et de son bouton central. */}
      <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] -mx-4 flex flex-col gap-2 border-t border-border bg-surface px-4 pt-3 pb-8 md:bottom-0 md:mx-0 md:pb-3">
        {actionFailed && <Alert variant="error" title={t("thread.failed")} />}
        {failure && (
          <Alert
            variant="error"
            title={
              failure.reason === "slow"
                ? t("errors.slow", { minutes: failure.minutes ?? 1 })
                : t(`errors.${failure.reason}`)
            }
          />
        )}
        {notice && (
          <p role="status" className="flex items-center gap-2 text-caption text-dark">
            <Clock aria-hidden className="size-5 shrink-0 text-primary" />
            {t("errors.queued")}
          </p>
        )}
        {closed ? (
          <p className="text-body text-dark" data-closed>
            {closed}
          </p>
        ) : (
          <MessageInput onSend={send} />
        )}
      </div>

      {reported && (
        <Suspense fallback={null}>
          <ReportDialog
            target="message"
            targetId={reported.id}
            {...(reported.key ? { messageKey: reported.key, note: t("thread.reportNote") } : {})}
            onClose={() => setReported(null)}
          />
        </Suspense>
      )}
    </div>
  );
}
