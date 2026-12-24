"use client";

import { Lock, Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { messagingLimits } from "@/constants/messaging";
import { refreshKeyState } from "@/hooks/use-message-key";
import { Link, useRouter } from "@/i18n/navigation";
import { sendSealed } from "@/lib/messaging/sealed-send";
import { refusalOf } from "@/lib/messaging/send";
import type { Correspondent, MessagingRefusal } from "@/lib/messaging/types";
import { newClientId } from "@/lib/offline/client-id";
import { socialRequest } from "@/lib/social/client";
import type { StartConversationBody } from "@/lib/validations/messaging";

type Failure = {
  reason: MessagingRefusal | "network" | "newLimit" | "daily" | "login" | "slow" | "locked";
  minutes?: number;
};

export type NewConversationDialogProps = {
  recipient: Pick<Correspondent, "name" | "avatar">;
  /** Ce que la demande envoie au serveur : une personne, un produit ou une boutique. */
  opening: StartConversationBody;
  /** La personne connectée ; `null` tant que la page ne le sait pas. */
  userId: string | null;
  onClose: () => void;
};

/** Écrire à quelqu'un pour la première fois : la conversation s'ouvre avec ce premier message. */
export function NewConversationDialog({ recipient, opening, userId, onClose }: NewConversationDialogProps) {
  const t = useTranslations("messaging");
  const router = useRouter();
  const field = useId();
  const [content, setContent] = useState("");
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  // Le même texte renvoyé après une coupure garde son identifiant : il ne part pas deux fois.
  const attempt = useRef<{ content: string; clientId: string } | null>(null);

  // Sa propre clé est créée si besoin, pendant que la personne écrit.
  useEffect(() => {
    if (userId) void refreshKeyState(userId);
  }, [userId]);

  const slow = (seconds: number): Failure => ({ reason: "slow", minutes: Math.max(1, Math.ceil(seconds / 60)) });

  async function deliver(sender: string): Promise<Failure | string> {
    await refreshKeyState(sender);
    const conversation = await socialRequest<{ id: string }>("/api/conversations", { method: "POST", body: opening });
    if (!conversation.ok) {
      if (conversation.code === "network") return { reason: "network" };
      if (conversation.code === "UNAUTHENTICATED") return { reason: "login" };
      if (conversation.code === "RATE_LIMITED") {
        return conversation.fields?.includes("messaging.daily")
          ? { reason: "newLimit" }
          : slow(conversation.retryAfterSeconds ?? 60);
      }
      return { reason: refusalOf(conversation.code, conversation.fields) };
    }

    if (attempt.current?.content !== content) attempt.current = { content, clientId: newClientId() };
    const outcome = await sendSealed({
      userId: sender,
      conversationId: conversation.data.id,
      clientId: attempt.current.clientId,
      content,
    });
    switch (outcome.status) {
      case "sent":
        return conversation.data.id;
      case "offline":
      case "stale":
        return { reason: "network" };
      case "login":
        return { reason: "login" };
      case "locked":
        return { reason: "locked" };
      case "slow":
        return outcome.daily ? { reason: "daily" } : slow(outcome.retryAfterSeconds);
      case "refused":
        return { reason: outcome.reason };
    }
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    if (sending || !userId || content.trim() === "") return;
    setSending(true);
    setFailure(null);
    const result = await deliver(userId);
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
        <p className="flex items-start gap-2 text-caption text-dark" data-encryption-notice>
          <Lock aria-hidden className="size-5 shrink-0 text-primary" />
          {t("new.encrypted", { name })}
        </p>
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
        {failure?.reason === "locked" && (
          <Link href="/dashboard/messages" prefetch={false} className="self-start text-button">
            {t("new.setup")}
          </Link>
        )}
        <Button
          type="submit"
          icon={Send}
          loading={sending}
          disabled={!userId || content.trim() === ""}
          className="self-end"
        >
          {t("input.send")}
        </Button>
      </form>
    </Modal>
  );
}
