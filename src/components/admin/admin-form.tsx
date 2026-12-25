"use client";

import { Save } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useRouter } from "@/i18n/navigation";
import type { ActionResult } from "@/lib/security/action-handler";

import { ActionError, PasswordField, thrownCodeOf, useReauth } from "./confirm-dialog";

export type Field = {
  name: string;
  label: string;
  hint?: string;
  required?: boolean;
  maxLength?: number;
} & (
  | { kind: "text" | "url" | "number" | "checkbox" }
  | { kind: "textarea"; rows?: number }
  | { kind: "select"; options: readonly { value: string; label: string }[] }
);

type Values = Record<string, string | boolean>;

type AdminFormProps = {
  fields: readonly Field[];
  initial: Values;
  /** Valeurs envoyées telles quelles, comme l'identifiant de l'objet modifié. */
  fixed?: Record<string, string | number> | undefined;
  action: (input: unknown) => Promise<ActionResult<unknown>>;
  submitLabel: string;
  success: string;
  /** Champs vidés après un envoi réussi : pour un formulaire d'ajout. */
  reset?: boolean;
  /** Page à ouvrir après un envoi réussi. */
  after?: "/admin/contenus/actualites" | undefined;
};

/**
 * Un formulaire de l'administration : les champs, l'envoi par une action serveur, les champs
 * refusés signalés, et le mot de passe demandé quand le serveur l'exige.
 */
export function AdminForm({ fields, initial, fixed, action, submitLabel, success, reset, after }: AdminFormProps) {
  const t = useTranslations("admin.form");
  const router = useRouter();
  const id = useId();
  const reauth = useReauth();
  const [values, setValues] = useState<Values>(initial);
  const [invalid, setInvalid] = useState<readonly string[]>([]);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  const set = (name: string, value: string | boolean) => {
    setSaved(false);
    setValues((current) => ({ ...current, [name]: value }));
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setSaved(false);
    setRefusal(null);
    setInvalid([]);

    const input: Record<string, unknown> = { ...fixed };
    for (const field of fields) {
      const value = values[field.name] ?? "";
      input[field.name] = field.kind === "number" ? Number(value) : value;
    }

    const code = await reauth.run(async () => {
      try {
        const result = await action(input);
        if (result.ok) {
          setSaved(true);
          if (reset) setValues(initial);
          if (after) router.replace(after);
          else router.refresh();
          return null;
        }
        if (result.error.fields) setInvalid(result.error.fields);
        return result.error.code;
      } catch (error) {
        return thrownCodeOf(error);
      }
    });
    setRefusal(code);
    setBusy(false);
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      {fields.map((field) => {
        const inputId = `${id}-${field.name}`;
        const wrong = invalid.includes(field.name);
        const described = [field.hint ? `${inputId}-hint` : "", wrong ? `${inputId}-error` : ""].join(" ").trim();
        const common = {
          id: inputId,
          required: field.required,
          "aria-invalid": wrong,
          "aria-describedby": described || undefined,
        };

        if (field.kind === "checkbox") {
          return (
            <label key={field.name} className="flex min-h-12 cursor-pointer items-center gap-3 text-body">
              <input
                type="checkbox"
                checked={values[field.name] === true}
                onChange={(event) => set(field.name, event.target.checked)}
                className="size-7 shrink-0 accent-primary"
              />
              {field.label}
            </label>
          );
        }

        const value = String(values[field.name] ?? "");
        return (
          <div key={field.name} className="flex flex-col gap-2">
            <Label htmlFor={inputId}>{field.label}</Label>
            {field.kind === "textarea" ? (
              <Textarea
                {...common}
                rows={field.rows ?? 3}
                maxLength={field.maxLength}
                value={value}
                onChange={(event) => set(field.name, event.target.value)}
              />
            ) : field.kind === "select" ? (
              <Select {...common} value={value} onChange={(event) => set(field.name, event.target.value)}>
                {field.options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            ) : (
              <Input
                {...common}
                type={field.kind === "number" ? "number" : field.kind}
                inputMode={field.kind === "number" ? "numeric" : undefined}
                maxLength={field.maxLength}
                value={value}
                onChange={(event) => set(field.name, event.target.value)}
              />
            )}
            {field.hint && (
              <p id={`${inputId}-hint`} className="text-caption text-gray">
                {field.hint}
              </p>
            )}
            {wrong && (
              <p id={`${inputId}-error`} className="text-caption text-error-text">
                {t("invalid")}
              </p>
            )}
          </div>
        );
      })}
      <PasswordField reauth={reauth} />
      {refusal && <ActionError code={refusal} />}
      {saved && <Alert variant="success" title={success} />}
      <Button type="submit" icon={Save} loading={busy} className="self-start px-4">
        {submitLabel}
      </Button>
    </form>
  );
}
