"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Modal } from "@/components/ui/modal";
import { reportReasons, type ReportReason, type ReportTarget } from "@/constants/social";
import { socialRequest, type SocialFailure } from "@/lib/social/client";

import { reportReasonIcons } from "./report-reason-icons";
import { SocialError } from "./social-error";

export type ReportDialogProps = {
  target: ReportTarget;
  targetId: string;
  /** Message chiffré : sa clé, remise avec le signalement pour que la modération le lise. */
  messageKey?: string;
  /** Ce que la personne doit savoir avant de signaler. */
  note?: string;
  onClose: () => void;
};

/** Signaler en un geste : cinq motifs, chacun avec son dessin. */
export function ReportDialog({ target, targetId, messageKey, note, onClose }: ReportDialogProps) {
  const t = useTranslations("social.report");
  const [state, setState] = useState<"choosing" | "sending" | "sent">("choosing");
  const [failure, setFailure] = useState<SocialFailure | null>(null);

  async function send(reason: ReportReason) {
    setState("sending");
    setFailure(null);
    const result = await socialRequest<null>("/api/reports", {
      method: "POST",
      body: { target_type: target, target_id: targetId, reason, ...(messageKey ? { message_key: messageKey } : {}) },
    });
    if (result.ok) setState("sent");
    else {
      setState("choosing");
      setFailure(result);
    }
  }

  return (
    <Modal open onOpenChange={(open) => !open && onClose()} title={t("title")} closeLabel={t("close")}>
      {state === "sent" ? (
        <Alert variant="success" title={t("sent")} />
      ) : (
        <div className="flex flex-col gap-4">
          {note && <p className="text-body text-dark">{note}</p>}
          <ul className="grid grid-cols-2 gap-3">
            {reportReasons.map((reason) => {
              const Icon = reportReasonIcons[reason];
              return (
                <li key={reason}>
                  <button
                    type="button"
                    disabled={state === "sending"}
                    onClick={() => void send(reason)}
                    data-reason={reason}
                    className="flex min-h-24 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-border p-3 text-button text-dark transition-colors hover:bg-primary-soft disabled:opacity-50"
                  >
                    <Icon aria-hidden className="size-8 shrink-0 text-primary" />
                    {t(reason)}
                  </button>
                </li>
              );
            })}
          </ul>
          <SocialError failure={failure} />
        </div>
      )}
    </Modal>
  );
}
