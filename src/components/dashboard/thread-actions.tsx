"use client";

import { Archive, ArchiveRestore, Ban, EllipsisVertical, Flag, Trash2, UserCheck, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { lazy, Suspense, useState } from "react";

import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import type { ConversationView } from "@/lib/messaging/types";

// La fenêtre de signalement n'est téléchargée que si quelqu'un veut signaler.
const ReportDialog = lazy(() =>
  import("@/components/plantations/report-dialog").then((module) => ({ default: module.ReportDialog })),
);

export type ThreadAction = "archive" | "unarchive" | "delete" | "block" | "unblock";

type ThreadActionsProps = {
  conversation: ConversationView;
  /** Rend `false` quand l'action n'a pas abouti. */
  onAction: (action: ThreadAction) => Promise<boolean>;
};

/** Ces deux gestes se confirment. */
const confirmed = {
  delete: { question: "deleteConfirm", answer: "confirmDelete" },
  block: { question: "blockConfirm", answer: "confirmBlock" },
} as const;

export function ThreadActions({ conversation, onAction }: ThreadActionsProps) {
  const t = useTranslations("messaging.thread");
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState<keyof typeof confirmed | null>(null);
  const [reporting, setReporting] = useState(false);
  const [busy, setBusy] = useState(false);

  async function run(action: ThreadAction) {
    setBusy(true);
    await onAction(action);
    setBusy(false);
    setAsking(null);
    setOpen(false);
  }

  const entry = (key: string, label: string, Icon: LucideIcon, onClick: () => void) => (
    <li key={key}>
      <button
        type="button"
        disabled={busy}
        onClick={onClick}
        data-action={key}
        className="flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-md px-3 text-start text-button text-dark hover:bg-primary-soft disabled:opacity-50"
      >
        <Icon aria-hidden className="size-6 shrink-0 text-primary" />
        {label}
      </button>
    </li>
  );

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        aria-label={t("options")}
        data-thread-options
        className="inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-md hover:bg-primary-soft"
      >
        <EllipsisVertical aria-hidden className="size-7" />
      </button>

      {open && (
        <ul className="flex basis-full flex-col rounded-lg border border-border bg-surface p-2 shadow-card">
          {conversation.archived
            ? entry("unarchive", t("unarchive"), ArchiveRestore, () => void run("unarchive"))
            : entry("archive", t("archive"), Archive, () => void run("archive"))}
          {entry("delete", t("delete"), Trash2, () => setAsking("delete"))}
          {conversation.blockedByMe
            ? entry("unblock", t("unblock"), UserCheck, () => void run("unblock"))
            : entry("block", t("block"), Ban, () => setAsking("block"))}
          {conversation.other.active && entry("report", t("reportPerson"), Flag, () => setReporting(true))}
        </ul>
      )}

      {asking && (
        <Modal open onOpenChange={(next) => !next && setAsking(null)} title={t(asking)} closeLabel={t("close")}>
          <div className="flex flex-col gap-4">
            <p className="text-body">{t(confirmed[asking].question)}</p>
            <div className="flex flex-wrap gap-3">
              <Button variant="destructive" loading={busy} onClick={() => void run(asking)} data-confirm>
                {t(confirmed[asking].answer)}
              </Button>
              <Button variant="ghost" onClick={() => setAsking(null)}>
                {t("cancel")}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {reporting && (
        <Suspense fallback={null}>
          <ReportDialog target="profile" targetId={conversation.other.id} onClose={() => setReporting(false)} />
        </Suspense>
      )}
    </>
  );
}
