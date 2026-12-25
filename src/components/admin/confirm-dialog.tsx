"use client";

import { RotateCw, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { unstable_isUnrecognizedActionError as isUnknownAction } from "next/navigation";
import { useId, useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { confirmIdentityAction } from "@/services/admin/actions";

/** Le code d'une action serveur qui n'a rendu aucune réponse : site mis à jour, ou réseau coupé. */
export function thrownCodeOf(error: unknown): "OUTDATED" | "NETWORK" {
  return isUnknownAction(error) ? "OUTDATED" : "NETWORK";
}

/** Ce que le serveur répond quand le mot de passe doit être redonné. */
const REAUTH = "REAUTH_REQUIRED";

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
    case "INVALID_CREDENTIALS":
      return "password";
    case "RATE_LIMITED":
      return "tooMany";
    case "VALIDATION_FAILED":
      return "invalid";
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

/**
 * La confirmation par mot de passe d'une action sensible. `run` envoie l'action ; quand le serveur
 * exige le mot de passe, le champ apparaît, et l'envoi suivant le confirme d'abord.
 */
export function useReauth() {
  const [asked, setAsked] = useState(false);
  const [password, setPassword] = useState("");

  async function run(send: () => Promise<string | null>): Promise<string | null> {
    if (asked) {
      try {
        const confirmed = await confirmIdentityAction({ password });
        if (!confirmed.ok) return confirmed.error.code;
      } catch (error) {
        return thrownCodeOf(error);
      }
    }
    const code = await send();
    if (code === REAUTH) {
      setAsked(true);
      return null;
    }
    return code;
  }

  return { asked, password, setPassword, run };
}

export function PasswordField({ reauth }: { reauth: ReturnType<typeof useReauth> }) {
  const t = useTranslations("admin.reauth");
  const id = useId();

  if (!reauth.asked) return null;
  return (
    <div className="flex flex-col gap-2" data-reauth>
      <Alert variant="info" title={t("title")} />
      <Label htmlFor={id}>{t("password")}</Label>
      <Input
        id={id}
        type="password"
        autoComplete="current-password"
        autoFocus
        maxLength={200}
        value={reauth.password}
        onChange={(event) => reauth.setPassword(event.target.value)}
      />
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
  const reauth = useReauth();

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
    let done = false;
    const code = await reauth.run(async () => {
      const answer = await onSubmit(value);
      done = answer === null;
      return answer;
    });
    if (code !== null) setRefusal(code);
    // Sans réponse positive (refus, ou mot de passe à donner), le bouton redevient utilisable.
    if (!done) setBusy(false);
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
        <PasswordField reauth={reauth} />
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
