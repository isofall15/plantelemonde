"use client";

import { Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useRef, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { messagingLimits } from "@/constants/messaging";

/** Sous cette marge, on dit combien de caractères il reste. */
const WARN_UNDER = 100;

type MessageInputProps = {
  /** Vrai quand le message est parti, ou gardé pour plus tard : le champ est alors vidé. */
  onSend: (content: string) => Promise<boolean>;
};

export function MessageInput({ onSend }: MessageInputProps) {
  const t = useTranslations("messaging.input");
  const field = useId();
  const input = useRef<HTMLTextAreaElement>(null);
  const [content, setContent] = useState("");
  const [sending, setSending] = useState(false);
  const remaining = messagingLimits.messageMax - content.length;

  async function send(event?: FormEvent) {
    event?.preventDefault();
    const written = content;
    if (sending || written.trim() === "") return;
    setSending(true);
    const done = await onSend(written);
    setSending(false);
    // Ce qui a été tapé pendant l'envoi reste.
    if (done) setContent((current) => (current === written ? "" : current));
    input.current?.focus();
  }

  return (
    <form onSubmit={(event) => void send(event)} className="flex flex-col gap-1" data-message-form>
      <div className="flex items-end gap-2">
        <label htmlFor={field} className="sr-only">
          {t("label")}
        </label>
        <Textarea
          ref={input}
          id={field}
          rows={2}
          value={content}
          onChange={(event) => setContent(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) void send();
          }}
          maxLength={messagingLimits.messageMax}
          placeholder={t("placeholder")}
          className="max-h-40 min-h-16 min-w-0 flex-1 resize-y py-2"
        />
        <Button type="submit" icon={Send} loading={sending} disabled={content.trim() === ""} className="min-h-16 px-4">
          <span className="max-sm:sr-only">{t("send")}</span>
        </Button>
      </div>
      {remaining < WARN_UNDER && <p className="text-caption text-gray">{t("remaining", { count: remaining })}</p>}
    </form>
  );
}
