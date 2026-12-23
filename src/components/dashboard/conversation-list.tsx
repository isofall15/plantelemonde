"use client";

import { MessagesSquare } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useMemo, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Avatar } from "@/components/ui/avatar";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { useLiveRefresh } from "@/hooks/use-live-refresh";
import { useMessageKey } from "@/hooks/use-message-key";
import { useOpenedMessages } from "@/hooks/use-opened-messages";
import { useTimeZone } from "@/hooks/use-local-time";
import { Link } from "@/i18n/navigation";
import { mergeConversations } from "@/lib/messaging/merge";
import type { ConversationPage } from "@/lib/messaging/types";
import { socialRequest } from "@/lib/social/client";
import { cn } from "@/lib/utils/cn";
import { formatDate } from "@/lib/utils/format";

import { EncryptionNotice } from "./encryption-notice";
import { KeyPrompt } from "./key-prompt";

type ConversationListProps = {
  initial: ConversationPage;
  archived: boolean;
  userId: string;
};

export function ConversationList({ initial, archived, userId }: ConversationListProps) {
  const t = useTranslations("messaging");
  const locale = useLocale();
  const timeZone = useTimeZone();
  const [items, setItems] = useState(initial.items);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const address = `/api/conversations?archived=${archived ? 1 : 0}`;

  const refresh = useCallback(() => {
    void socialRequest<ConversationPage>(address).then((result) => {
      if (result.ok) setItems((shown) => mergeConversations(shown, result.data.items));
    });
  }, [address]);
  useLiveRefresh(refresh);

  // Les aperçus sont chiffrés : ils s'ouvrent ici, avec la clé de l'appareil.
  const { key, refresh: readKey } = useMessageKey(userId);
  const last = useMemo(
    () =>
      items.flatMap((item) =>
        item.lastMessage
          ? [
              {
                ...item.lastMessage,
                id: `${item.id}:${item.lastMessage.clientId}`,
                conversationId: item.id,
                userId,
                otherId: item.other.id,
              },
            ]
          : [],
      ),
    [items, userId],
  );
  const opened = useOpenedMessages(last, key?.status === "ready" ? key.keyId : "");

  async function more() {
    setLoading(true);
    setFailed(false);
    const result = await socialRequest<ConversationPage>(`${address}&cursor=${cursor}`);
    setLoading(false);
    if (!result.ok) return setFailed(true);
    setItems((shown) => mergeConversations(result.data.items, shown));
    setCursor(result.data.nextCursor);
  }

  // L'alerte du chiffrement et la clé, que la liste soit vide ou non.
  const encryption = (
    <>
      <KeyPrompt userId={userId} state={key} onUnlocked={readKey} />
      <EncryptionNotice />
    </>
  );

  if (items.length === 0) {
    const nothing = archived ? (
      <EmptyState icon={MessagesSquare} title={t("archivedEmpty")} />
    ) : (
      <EmptyState
        icon={MessagesSquare}
        title={t("empty")}
        description={t("emptyHint")}
        action={
          <Link href="/galerie" className={buttonVariants({ variant: "secondary" })}>
            {t("gallery")}
          </Link>
        }
      />
    );
    return (
      <div className="flex flex-col gap-3">
        {encryption}
        {nothing}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {encryption}
      <ul className="flex flex-col gap-3">
        {items.map((item) => {
          const name = item.other.name || t("anonymous");
          const message = item.lastMessage;
          const text = message && (message.sealed ? opened.get(`${item.id}:${message.clientId}`)?.text : message.content);
          const preview = !message
            ? t("removed")
            : !text
              ? t("encryption.preview")
              : message.mine
                ? t("you", { content: text })
                : text;

          return (
            <li key={item.id}>
              <Link
                href={{ pathname: "/dashboard/messages/[id]", params: { id: item.id } }}
                prefetch={false}
                data-conversation={item.id}
                data-unread={item.unread}
                className={cn(
                  "flex min-h-20 items-center gap-3 rounded-lg border bg-surface p-3 text-dark no-underline hover:bg-primary-soft",
                  item.unread > 0 ? "border-primary shadow-card" : "border-border",
                )}
              >
                <span aria-hidden className="shrink-0">
                  <Avatar name={name} {...(item.other.avatar ? { src: item.other.avatar } : {})} size={48} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate text-button">{name}</span>
                    <time dateTime={item.lastAt} className="shrink-0 text-caption text-gray">
                      {formatDate(item.lastAt, locale, {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                        timeZone,
                      })}
                    </time>
                  </span>
                  <span className="flex items-center justify-between gap-2">
                    <span className={cn("min-w-0 truncate text-body", item.unread > 0 ? "font-semibold" : "text-gray")}>
                      {preview}
                    </span>
                    {item.unread > 0 && (
                      <span className="flex min-w-7 shrink-0 items-center justify-center rounded-full bg-primary px-2 text-caption leading-7 font-bold text-surface">
                        <span aria-hidden>{item.unread > 99 ? "99+" : item.unread}</span>
                        <span className="sr-only">{t("unread", { count: item.unread })}</span>
                      </span>
                    )}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {failed && <Alert variant="error" title={t("errors.network")} />}
      {cursor && (
        <Button variant="secondary" loading={loading} onClick={() => void more()} className="self-center">
          {t("more")}
        </Button>
      )}
    </div>
  );
}
