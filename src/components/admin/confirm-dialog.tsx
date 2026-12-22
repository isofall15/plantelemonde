"use client";

import { RotateCw, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { unstable_isUnrecognizedActionError as isUnknownAction } from "next/navigation";
import { useId, useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";

/** Le code d'une action serveur qui n'a rendu aucune réponse : site mis à jour, ou réseau coupé. */
export function thrownCodeOf(error: unknown): "OUTDATED" | "NETWORK" {
  return isUnknownAction(error) ? "OUTDATED" : "NETWORK";
}

/** Ce que l'écran sait dire d'une action refusée. */
function errorKeyOf(code: string) {
  switch (code) {
    case "CONFLICT":
      return "conflict";
    case "FORBIDDEN":
    case "ACCOUNT_SUSPENDED":
      return "forbidden";
    case "NOT_FOUND":
      return "notFound";
    case "OUTDATED":
      return "outdated";
    default:
      return "failed";
  }
}

export function ActionError({ code }: { code: string }) {
  const t = useTranslations("admin.errors");
  const key = errorKeyOf(code);

  return (
    <div className="flex flex-col gap-3">
      <Alert variant="error" title={t(key)} />
      {(key === "conflict" || key === "notFound" || key === "outdated") && (
        <Button variant="secondary" icon={RotateCw} onClick={() => window.location.reload()} className="px-4">
          {t("reload")}
        </Button>
      )}
    </div>
  );
}

type ConfirmDialogProps = {
  title: string;
  description?: string;
  submitLabel: string;
  icon: LucideIcon;
  destructive?: boolean;
  /** Le texte à écrire avant d'envoyer, s'il y en a un. */
  field?: { label: string; maxLength: number; required: boolean };
  /** Le libellé de la case à cocher avant d'envoyer, s'il y en a une. */
  confirmation?: string;
  /** Envoie. Rend `null` si c'est fait, sinon le code du refus. */
  onSubmit: (text: string) => Promise<string | null>;
  onClose: () => void;
};

/**
 * Une décision à confirmer, avec au besoin un motif et une case à cocher. À monter seulement
 * pendant qu'elle est ouverte : chaque ouverture repart de champs vides.
 */
export function ConfirmDialog({
  title,
  description,
  submitLabel,
  icon,
  destructive = false,
  field,
  confirmation,
  onSubmit,
  onClose,
}: ConfirmDialogProps) {
  const t = useTranslations("admin");
  const id = useId();
  const [text, setText] = useState("");
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<"required" | "confirm" | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setRefusal(null);
    const value = text.trim();
    if (field?.required && value === "") return setProblem("required");
    if (confirmation && !checked) return setProblem("confirm");

    setProblem(null);
    setBusy(true);
    // Fait : le bouton reste bloqué jusqu'à ce que l'écran suivant s'affiche ou que la boîte se ferme.
    const code = await onSubmit(value);
    if (code !== null) {
      setRefusal(code);
      setBusy(false);
    }
  }

  return (
    <Modal
      title={title}
      description={description}
      closeLabel={t("close")}
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        {field && (
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-text`}>{field.label}</Label>
            <Textarea
              id={`${id}-text`}
              value={text}
              maxLength={field.maxLength}
              required={field.required}
              aria-invalid={problem === "required"}
              aria-describedby={problem === "required" ? `${id}-problem` : undefined}
              onChange={(event) => setText(event.target.value)}
            />
          </div>
        )}
        {confirmation && (
          <label className="flex min-h-12 cursor-pointer items-center gap-3 text-body">
            <input
              type="checkbox"
              checked={checked}
              aria-describedby={problem === "confirm" ? `${id}-problem` : undefined}
              onChange={(event) => setChecked(event.target.checked)}
              className="size-7 shrink-0 accent-primary"
            />
            {confirmation}
          </label>
        )}
        <div aria-live="polite" className="empty:hidden">
          {problem && (
            <p id={`${id}-problem`} className="text-caption text-error-text">
              {t(`errors.${problem}`)}
            </p>
          )}
        </div>
        {refusal && <ActionError code={refusal} />}
        <Button type="submit" variant={destructive ? "destructive" : "primary"} size="lg" icon={icon} loading={busy} className="px-4">
          {submitLabel}
        </Button>
        <Button variant="secondary" size="lg" disabled={busy} onClick={onClose} className="px-4">
          {t("cancel")}
        </Button>
      </form>
    </Modal>
  );
}
