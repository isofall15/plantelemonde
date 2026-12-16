"use client";

import { CircleAlert } from "lucide-react";
import { useId, type ReactNode } from "react";
import {
  useController,
  type Control,
  type ControllerRenderProps,
  type FieldPath,
  type FieldValues,
} from "react-hook-form";

import { Label } from "./label";

/** Attributs à poser sur le champ pour le relier à son libellé, à son aide et à son erreur. */
type FieldAttributes = {
  id: string;
  "aria-invalid": boolean;
  "aria-describedby": string | undefined;
};

type FormFieldProps<
  TValues extends FieldValues,
  TName extends FieldPath<TValues>,
  TOutput,
> = {
  control: Control<TValues, unknown, TOutput>;
  name: TName;
  label: ReactNode;
  hint?: ReactNode;
  /** Traduit le message d'une erreur, quand le schéma ne porte que sa clé. */
  formatError?: (message: string) => string;
  children: (
    field: ControllerRenderProps<TValues, TName>,
    attributes: FieldAttributes,
  ) => ReactNode;
};

export function FormField<
  TValues extends FieldValues,
  TName extends FieldPath<TValues>,
  TOutput = TValues,
>({ control, name, label, hint, formatError, children }: FormFieldProps<TValues, TName, TOutput>) {
  const id = useId();
  const { field, fieldState } = useController<TValues, TName, TOutput>({ control, name });

  const raw = fieldState.error?.message;
  const message = raw && formatError ? formatError(raw) : raw;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint && hintId, message && errorId].filter(Boolean).join(" ");

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children(field, {
        id,
        "aria-invalid": Boolean(fieldState.error),
        "aria-describedby": describedBy || undefined,
      })}
      {hint && (
        <p id={hintId} className="text-caption text-gray">
          {hint}
        </p>
      )}
      {/* Région toujours présente, pour que les lecteurs d'écran annoncent l'erreur à son apparition. */}
      <div aria-live="polite" className="empty:-mt-2">
        {message && (
          <p id={errorId} className="flex items-start gap-2 text-caption text-error-text">
            <CircleAlert aria-hidden className="size-5 shrink-0" />
            {message}
          </p>
        )}
      </div>
    </div>
  );
}
