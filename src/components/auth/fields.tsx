"use client";

import { Eye, EyeOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type ComponentProps, type ReactNode } from "react";
import type { Control, FieldPath, FieldValues } from "react-hook-form";

import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { passwordStrength, type PasswordStrength } from "@/lib/auth/password-strength";
import { cn } from "@/lib/utils/cn";
import { CODE_LENGTH, type ValidationKey } from "@/lib/validations/auth";

type FieldProps<TValues extends FieldValues> = {
  control: Control<TValues>;
  name: FieldPath<TValues>;
  label: ReactNode;
  hint?: ReactNode;
};

type TextFieldProps<TValues extends FieldValues> = FieldProps<TValues> &
  Pick<ComponentProps<"input">, "type" | "autoComplete" | "inputMode" | "autoCapitalize" | "spellCheck">;

function useValidationMessage() {
  const t = useTranslations("auth");
  // Les schémas de validations/auth.ts portent une clé en guise de message.
  return (key: string) => t(`validation.${key as ValidationKey}`);
}

const largeInput = "min-h-14";

export function TextField<TValues extends FieldValues>({
  control,
  name,
  label,
  hint,
  ...input
}: TextFieldProps<TValues>) {
  const formatError = useValidationMessage();

  return (
    <FormField control={control} name={name} label={label} hint={hint} formatError={formatError}>
      {(field, attributes) => <Input {...field} {...attributes} {...input} className={largeInput} />}
    </FormField>
  );
}

type PasswordFieldProps<TValues extends FieldValues> = FieldProps<TValues> & {
  autoComplete: "current-password" | "new-password";
  /** Montre la solidité du mot de passe pendant la saisie. */
  meter?: boolean;
};

export function PasswordField<TValues extends FieldValues>({
  control,
  name,
  label,
  hint,
  autoComplete,
  meter = false,
}: PasswordFieldProps<TValues>) {
  const t = useTranslations("auth");
  const formatError = useValidationMessage();
  const [shown, setShown] = useState(false);
  const Icon = shown ? EyeOff : Eye;

  return (
    <FormField control={control} name={name} label={label} hint={hint} formatError={formatError}>
      {(field, attributes) => (
        <>
          <div className="relative">
            <Input
              {...field}
              {...attributes}
              type={shown ? "text" : "password"}
              autoComplete={autoComplete}
              autoCapitalize="none"
              spellCheck={false}
              className={cn(largeInput, "pe-16")}
            />
            <button
              type="button"
              onClick={() => setShown(!shown)}
              aria-label={shown ? t("hidePassword") : t("showPassword")}
              className="absolute inset-y-0 end-0 flex w-14 cursor-pointer items-center justify-center rounded-md text-primary hover:bg-primary-soft"
            >
              <Icon aria-hidden className="size-6" />
            </button>
          </div>
          {meter && <StrengthMeter value={String(field.value ?? "")} />}
        </>
      )}
    </FormField>
  );
}

const meters: Record<PasswordStrength, { bars: number; color: string }> = {
  weak: { bars: 1, color: "bg-error" },
  medium: { bars: 2, color: "bg-accent" },
  strong: { bars: 3, color: "bg-success" },
};

/** Solidité du mot de passe, en barres et en mots : la couleur ne porte pas seule l'information. */
function StrengthMeter({ value }: { value: string }) {
  const t = useTranslations("auth");
  const level = value ? passwordStrength(value) : null;

  return (
    <div aria-live="polite" className="empty:hidden">
      {level && (
        <div data-strength={level} className="flex items-center gap-3">
          <span aria-hidden className="flex gap-1">
            {[0, 1, 2].map((bar) => (
              <span
                key={bar}
                className={cn("h-2 w-8 rounded-full", bar < meters[level].bars ? meters[level].color : "bg-border")}
              />
            ))}
          </span>
          <span className="text-caption text-dark">{t(`strength.${level}`)}</span>
        </div>
      )}
    </div>
  );
}

/** Un seul champ pour les six chiffres : le collage et le remplissage automatique fonctionnent. */
export function CodeField<TValues extends FieldValues>({ control, name, label }: FieldProps<TValues>) {
  const formatError = useValidationMessage();

  return (
    <FormField control={control} name={name} label={label} formatError={formatError}>
      {(field, attributes) => (
        <Input
          {...field}
          {...attributes}
          // « 123 456 » collé depuis l'e-mail donne « 123456 ».
          onChange={(event) => field.onChange(event.target.value.replace(/\D/g, "").slice(0, CODE_LENGTH))}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          className={cn(largeInput, "text-center text-h3 tracking-widest")}
        />
      )}
    </FormField>
  );
}
