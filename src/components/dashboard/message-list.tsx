"use client";

import { Clock, Flag, TriangleAlert, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { useTimeZone } from "@/hooks/use-local-time";
import { containsLink } from "@/lib/messaging/links";
import type { Message } from "@/lib/messaging/types";
import { createMessageQueue, type QueuedMessage } from "@/lib/offline/message-queue";
import { cn } from "@/lib/utils/cn";
import { formatDate } from "@/lib/utils/format";

type MessageListProps = {
  /** La personne avec qui l'on parle, pour les lecteurs d'écran. */
  name: string;
  messages: Message[];
  /** Ce qui attend sur l'appareil, affiché à la suite. */
  queued: QueuedMessage[];
  onReport: (messageId: string) => void;
};

/** Les bulles d'une conversation : du texte, rien que du texte. */
export function MessageList({ name, messages, queued, onReport }: MessageListProps) {
  const t = useTranslations("messaging");
  const locale = useLocale();
  const timeZone = useTimeZone();
  const stamp = (date: string) =>
    formatDate(date, locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone });

  return (
    <ol aria-label={t("thread.log")} className="flex flex-1 flex-col justify-end gap-3">
      {messages.map((message) => (
        <li
          key={message.id}
          data-message={message.id}
          data-mine={message.mine}
          className={cn("flex max-w-[85%] flex-col gap-1", message.mine ? "items-end self-end" : "items-start self-start")}
        >
          <span className="sr-only">{message.mine ? t("thread.mine") : name}</span>
          {/* Ni HTML, ni lien cliquable. */}
          <p
            className={cn(
              "max-w-full rounded-xl px-4 py-2 text-body whitespace-pre-line [overflow-wrap:anywhere]",
              message.mine ? "bg-primary text-surface" : "border border-border bg-surface text-dark",
            )}
          >
            {message.content}
          </p>
          {!message.mine && containsLink(message.content) && (
            <p className="flex items-start gap-2 text-caption text-dark" data-link-warning>
              <TriangleAlert aria-hidden className="size-5 shrink-0 text-error" />
              {t("thread.link")}
            </p>
          )}
          <span className="flex items-center gap-1 text-caption text-gray">
            <time dateTime={message.createdAt}>{stamp(message.createdAt)}</time>
            {!message.mine && (
              <button
                type="button"
                onClick={() => onReport(message.id)}
                aria-label={t("thread.report")}
                data-report="message"
                className="inline-flex size-12 cursor-pointer items-center justify-center rounded-md hover:bg-primary-soft"
              >
                <Flag aria-hidden className="size-5" />
              </button>
            )}
          </span>
        </li>
      ))}
      {queued.map((item) => (
        <li
          key={item.clientId}
          data-queued={item.refused ? "refused" : "pending"}
          className="flex max-w-[85%] flex-col items-end gap-1 self-end"
        >
          <p className="max-w-full rounded-xl border-2 border-dashed border-primary bg-primary-soft px-4 py-2 text-body whitespace-pre-line text-dark [overflow-wrap:anywhere]">
            {item.content}
          </p>
          <span className="flex flex-wrap items-center justify-end gap-2 text-caption text-gray">
            {item.refused ? (
              <>
                <TriangleAlert aria-hidden className="size-5 shrink-0 text-error" />
                <span>
                  {t("thread.refused")} · {t(`errors.${item.refused}`)}
                </span>
                <Button variant="ghost" icon={X} className="px-3" onClick={() => void createMessageQueue().remove(item.clientId)}>
                  {t("thread.discard")}
                </Button>
              </>
            ) : (
              <>
                <Clock aria-hidden className="size-5 shrink-0" />
                {t("thread.queued")}
              </>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}
