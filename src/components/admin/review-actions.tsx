"use client";

import { Check, Flag, PencilLine, Send, Trash2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useRouter } from "@/i18n/navigation";
import { REASON_MAX_LENGTH, type QueueDone } from "@/lib/validations/admin";
import { MODERATION_NOTE_MAX_LENGTH } from "@/lib/validations/plantation";
import { removePlantationAction } from "@/services/admin/actions";
import type { ReviewDetails } from "@/services/admin/review";

import { ActionError, ConfirmDialog, thrownCodeOf } from "./confirm-dialog";

type Decision = Exclude<QueueDone, "approve">;

async function codeOf(response: Response): Promise<string> {
  try {
    const answer = (await response.json()) as { error?: { code?: unknown } };
    return typeof answer.error?.code === "string" ? answer.error.code : "INTERNAL";
  } catch {
    return "INTERNAL";
  }
}

type ReviewActionsProps = {
  id: string;
  seenAt: string;
  can: ReviewDetails["can"];
  own: boolean;
  hasPhoto: boolean;
  /** L'état et les filtres de la liste d'où l'on vient, pour y revenir après la décision. */
  back: Record<string, string>;
};

/** Les décisions possibles sur une déclaration. Chacune est revérifiée par le serveur. */
export function ReviewActions({ id, seenAt, can, own, hasPhoto, back }: ReviewActionsProps) {
  const t = useTranslations("admin.review.actions");
  const router = useRouter();
  const [open, setOpen] = useState<Decision | null>(null);
  const [approving, setApproving] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  async function moderate(body: Record<string, string>): Promise<string | null> {
    try {
      const response = await fetch(`/api/plantations/${encodeURIComponent(id)}/moderation`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ seen_at: seenAt, ...body }),
      });
      return response.ok ? null : await codeOf(response);
    } catch {
      return "NETWORK";
    }
  }

  async function remove(reason: string): Promise<string | null> {
    try {
      const result = await removePlantationAction({ id, seen_at: seenAt, reason, confirm: true });
      return result.ok ? null : result.error.code;
    } catch (error) {
      return thrownCodeOf(error);
    }
  }

  /** Une décision prise ramène à la liste ; une session fermée, à la connexion. */
  async function conclude(done: QueueDone, call: Promise<string | null>): Promise<string | null> {
    const code = await call;
    if (code === null) router.replace({ pathname: "/admin/plantations", query: { ...back, fait: done } });
    else if (code === "UNAUTHENTICATED") router.replace("/connexion");
    else return code;
    return null;
  }

  async function approve() {
    setApproving(true);
    setRefusal(null);
    const code = await conclude("approve", moderate({ action: "approve" }));
    if (code !== null) {
      setRefusal(code);
      setApproving(false);
    }
  }

  const close = () => setOpen(null);
  const show = (decision: Decision) => {
    setRefusal(null);
    setOpen(decision);
  };

  return (
    <section aria-labelledby="decision" className="flex flex-col gap-3">
      <h2 id="decision" className="text-h3">
        {t("title")}
      </h2>

      {own && !can.approve && <Alert variant="info" title={t("ownTree")} />}
      {!hasPhoto && <Alert variant="info" title={t("needsPhoto")} />}
      {refusal && <ActionError code={refusal} />}

      {can.approve && (
        <Button size="lg" icon={Check} loading={approving} onClick={approve} className="min-h-16 px-4">
          {t("approve")}
        </Button>
      )}
      {can.requestCorrection && (
        <Button variant="secondary" size="lg" icon={PencilLine} disabled={approving} onClick={() => show("request_correction")} className="min-h-16 px-4">
          {t("correction")}
        </Button>
      )}
      {can.reject && (
        <Button variant="destructive" size="lg" icon={X} disabled={approving} onClick={() => show("reject")} className="min-h-16 px-4">
          {t("reject")}
        </Button>
      )}
      {can.flag && (
        <Button variant="secondary" size="lg" icon={Flag} disabled={approving} onClick={() => show("flag")} className="min-h-16 px-4">
          {t("flag")}
        </Button>
      )}
      <Button variant="destructive" size="lg" icon={Trash2} disabled={approving} onClick={() => show("remove")} className="mt-3 min-h-16 px-4">
        {t("remove")}
      </Button>

      {open === "reject" && (
        <ConfirmDialog
          title={t("rejectTitle")}
          description={t("rejectDescription")}
          submitLabel={t("reject")}
          icon={X}
          destructive
          field={{ label: t("reasonLabel"), maxLength: MODERATION_NOTE_MAX_LENGTH, required: true }}
          onSubmit={(reason) => conclude("reject", moderate({ action: "reject", reason }))}
          onClose={close}
        />
      )}
      {open === "request_correction" && (
        <ConfirmDialog
          title={t("correctionTitle")}
          description={t("correctionDescription")}
          submitLabel={t("send")}
          icon={Send}
          field={{ label: t("messageLabel"), maxLength: MODERATION_NOTE_MAX_LENGTH, required: true }}
          onSubmit={(message) => conclude("request_correction", moderate({ action: "request_correction", message }))}
          onClose={close}
        />
      )}
      {open === "flag" && (
        <ConfirmDialog
          title={t("flagTitle")}
          description={t("flagDescription")}
          submitLabel={t("flag")}
          icon={Flag}
          field={{ label: t("flagLabel"), maxLength: MODERATION_NOTE_MAX_LENGTH, required: false }}
          onSubmit={(reason) => conclude("flag", moderate(reason ? { action: "flag", reason } : { action: "flag" }))}
          onClose={close}
        />
      )}
      {open === "remove" && (
        <ConfirmDialog
          title={t("removeTitle")}
          description={t("removeDescription")}
          submitLabel={t("removeSubmit")}
          icon={Trash2}
          destructive
          field={{ label: t("reasonLabel"), maxLength: REASON_MAX_LENGTH, required: true }}
          confirmation={t("removeConfirm")}
          onSubmit={(reason) => conclude("remove", remove(reason))}
          onClose={close}
        />
      )}
    </section>
  );
}
