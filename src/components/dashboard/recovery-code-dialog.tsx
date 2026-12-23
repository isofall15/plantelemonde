"use client";

import { Check, Copy, Lock } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { SpeakButton } from "@/components/ui/speak-button";
import { publishKeyState } from "@/hooks/use-message-key";
import { formatRecoveryCode } from "@/lib/messaging/recovery";

type RecoveryCodeDialogProps = { userId: string; keyId: string; code: string };

/**
 * L'alerte du chiffrement, avec le code de secours. Fermée sans « J'ai gardé mon code », elle
 * revient à la prochaine visite : le code reste sur l'appareil jusque-là.
 */
export function RecoveryCodeDialog({ userId, keyId, code }: RecoveryCodeDialogProps) {
  const t = useTranslations("messaging.code");
  const [open, setOpen] = useState(true);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(formatRecoveryCode(code));
      setCopied(true);
    } catch {
      // Presse-papiers refusé : le code reste à l'écran, à recopier ou photographier.
    }
  }

  async function done() {
    setSaving(true);
    setFailed(false);
    const { confirmRecoveryCode } = await import("@/lib/messaging/key-session");
    const kept = await confirmRecoveryCode(userId, keyId);
    setSaving(false);
    if (!kept) return setFailed(true);
    publishKeyState(userId, { status: "ready", keyId, pendingCode: null });
  }

  return (
    <Modal open={open} onOpenChange={setOpen} title={t("title")} closeLabel={t("close")}>
      <div className="flex flex-col gap-4" data-recovery-dialog>
        <div className="flex items-start gap-3">
          <Lock aria-hidden className="size-10 shrink-0 text-primary" />
          <p className="text-body">{t("lead")}</p>
          <SpeakButton
            text={`${t("title")}. ${t("lead")} ${t("explain")}`}
            label={t("listen")}
            stopLabel={t("stopListening")}
            className="shrink-0"
          />
        </div>
        <p className="text-body">{t("explain")}</p>
        {/* Des groupes de quatre chiffres, lus de gauche à droite dans toutes les langues. */}
        <p
          dir="ltr"
          className="grid grid-cols-3 gap-2 rounded-lg border-2 border-dashed border-primary bg-primary-soft p-4 text-center text-h3 tabular-nums"
          data-recovery-code={code}
        >
          {/* Le lecteur d'écran lit le code d'une traite ; les groupes ne sont que pour les yeux. */}
          <span className="sr-only">{t("label")}</span>
          <span className="sr-only">{formatRecoveryCode(code)}</span>
          {formatRecoveryCode(code)
            .split(" ")
            .map((group, index) => (
              <span key={index} aria-hidden>
                {group}
              </span>
            ))}
        </p>
        {failed && <Alert variant="error" title={t("failed")} />}
        <Button variant="secondary" icon={Copy} onClick={() => void copy()}>
          {copied ? t("copied") : t("copy")}
        </Button>
        <Button icon={Check} loading={saving} onClick={() => void done()} data-code-kept>
          {t("done")}
        </Button>
      </div>
    </Modal>
  );
}
