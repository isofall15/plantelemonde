"use client";

import { Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useRef, useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { messagingLimits } from "@/constants/messaging";
import { useRouter } from "@/i18n/navigation";
import { postMessage, refusalOf } from "@/lib/messaging/send";
import type { Correspondent, MessagingRefusal } from "@/lib/messaging/types";
import { newClientId } from "@/lib/offline/client-id";
import { socialRequest } from "@/lib/social/client";

type Failure = { reason: MessagingRefusal | "network" | "newLimit" | "daily" | "login" | "slow"; minutes?: number };

export type NewConversationDialogProps = {
  recipient: Correspondent;
  onClose: () => void;
};

/** Écrire à quelqu'un pour la première fois : la conversation s'ouvre avec ce premier message. */
export function NewConversationDialog({ recipient, onClose }: NewConversationDialogProps) {
  const t = useTranslations("messaging");
  const router = useRouter();
  const field = useId();
  const [content, setContent] = useState("");
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  // Le même texte renvoyé après une coupure garde son identifiant : il ne part pas deux fois.
  const attempt = useRef<{ content: string; clientId: string } | null>(null);

  const slow = (seconds: number): Failure => ({ reason: "slow", minutes: Math.max(1, Math.ceil(seconds / 60)) });

  async function deliver(): Promise<Failure | string> {
    const opened = await socialRequest<{ id: string }>("/api/conversations", {
      method: "POST",
      body: { recipient_id: recipient.id },
    });
    if (!opened.ok) {
      if (opened.code === "network") return { reason: "network" };
      if (opened.code === "UNAUTHENTICATED") return { reason: "login" };
      if (opened.code === "RATE_LIMITED") {
        return opened.fields?.includes("messaging.daily") ? { reason: "newLimit" } : slow(opened.retryAfterSeconds ?? 60);
      }
      return { reason: refusalOf(opened.code, opened.fields) };
    }

    if (attempt.current?.content !== content) attempt.current = { content, clientId: newClientId() };
    const outcome = await postMessage(opened.data.id, { client_id: attempt.current.clientId, content });
    switch (outcome.status) {
      case "sent":
        return opened.data.id;
      case "offline":
        return { reason: "network" };
      case "login":
        return { reason: "login" };
      case "slow":
        return outcome.daily ? { reason: "daily" } : slow(outcome.retryAfterSeconds);
      case "refused":
        return { reason: outcome.reason };
    }
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    if (sending || content.trim() === "") return;
    setSending(true);
    setFailure(null);
    const result = await deliver();
    if (typeof result === "string") {
      router.push({ pathname: "/dashboard/messages/[id]", params: { id: result } });
      return;
    }
    setSending(false);
    setFailure(result);
  }

  const name = recipient.name || t("anonymous");

  return (
    <Modal open onOpenChange={(open) => !open && onClose()} title={t("new.title", { name })} closeLabel={t("new.close")}>
      <form onSubmit={(event) => void send(event)} className="flex flex-col gap-4" data-new-conversation>
        <span aria-hidden className="self-center">
          <Avatar name={name} {...(recipient.avatar ? { src: recipient.avatar } : {})} size={96} />
        </span>
        <label htmlFor={field} className="text-button">
          {t("input.label")}
        </label>
        <Textarea
          id={field}
          value={content}
          onChange={(event) => setContent(event.target.value)}
          maxLength={messagingLimits.messageMax}
          placeholder={t("input.placeholder")}
        />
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
        <Button type="submit" icon={Send} loading={sending} disabled={content.trim() === ""} className="self-end">
          {t("input.send")}
        </Button>
      </form>
    </Modal>
  );
}
