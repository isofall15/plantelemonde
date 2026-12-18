"use client";

import { useId } from "react";

type DataSaverToggleProps = {
  enabled: boolean;
  onChange: (enabled: boolean) => void;
  /** Les textes, traduits par l'appelant : ceux du site, ou ceux de la carte. */
  label: string;
  hint: string;
};

/** L'interrupteur du mode économie de données. */
export function DataSaverToggle({ enabled, onChange, label, hint }: DataSaverToggleProps) {
  const id = useId();

  return (
    <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border border-border bg-surface p-3 text-dark">
      <input
        type="checkbox"
        role="switch"
        checked={enabled}
        onChange={(event) => onChange(event.target.checked)}
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-hint`}
        className="size-6 shrink-0 cursor-pointer accent-primary"
      />
      <span className="flex min-w-0 flex-col">
        <span id={`${id}-label`} className="text-button">
          {label}
        </span>
        <span id={`${id}-hint`} className="text-caption text-gray">
          {hint}
        </span>
      </span>
    </label>
  );
}
