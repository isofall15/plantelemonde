"use client";

import { Clock, Flag, TriangleAlert, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { useTimeZone } from "@/hooks/use-local-time";
import { containsLink } from "@/lib/messaging/links";
import type { Opened } from "@/lib/messaging/open";
import type { Message } from "@/lib/messaging/types";
import { createMessageQueue, type QueuedMessage } from "@/lib/offline/message-queue";
import { cn } from "@/lib/utils/cn";
import { formatDate } from "@/lib/utils/format";

type MessageListProps = {
  /** La personne avec qui l'on parle, pour les lecteurs d'écran. */
  name: string;
  messages: Message[];
  /** Les textes déchiffrés, par identifiant de message. */
  opened: ReadonlyMap<string, Opened>;
  /** Ce qui attend sur l'appareil, affiché à la suite. */
  queued: QueuedMessage[];
  onReport: (messageId: string) => void;
};

/** Les bulles d'une conversation : du texte, rien que du texte. */
export function MessageList({ name, messages, opened, queued, onReport }: MessageListProps) {
  const t = useTranslations("messaging");
  const locale = useLocale();
  const timeZone = useTimeZone();
  const stamp = (date: string) =>
    formatDate(date, locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone });

  return (
    <ol aria-label={t("thread.log")} className="flex flex-1 flex-col justify-end gap-3">
      {messages.map((message) => {
        // En clair avant le chiffrement ; sinon ce que l'appareil a pu ouvrir.
        const open = message.sealed ? opened.get(message.id) : { text: message.content, key: null };
        const text = open?.text ?? null;
        const state = !open ? "pending" : text === null ? "closed" : "open";
        return (
        <li
          key={message.id}
          data-message={message.id}
          data-mine={message.mine}
          data-text={state}
          className={cn("flex max-w-[85%] flex-col gap-1", message.mine ? "items-end self-end" : "items-start self-start")}
        >
          <span className="sr-only">{message.mine ? t("thread.mine") : name}</span>
          {/* Ni HTML, ni lien cliquable. */}
          <p
            className={cn(
              "max-w-full rounded-xl px-4 py-2 text-body whitespace-pre-line [overflow-wrap:anywhere]",
              message.mine ? "bg-primary text-surface" : "border border-border bg-surface text-dark",
              state !== "open" && "italic",
            )}
          >
            {state === "open" ? text : state === "closed" ? t("encryption.unreadable") : "…"}
          </p>
          {!message.mine && text !== null && containsLink(text) && (
            <p className="flex items-start gap-2 text-caption text-dark" data-link-warning>
              <TriangleAlert aria-hidden className="size-5 shrink-0 text-error" />
              {t("thread.link")}
            </p>
          )}
          <span className="flex items-center gap-1 text-caption text-gray">
            <time dateTime={message.createdAt}>{stamp(message.createdAt)}</time>
            {!message.mine && state === "open" && (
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
        );
      })}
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
