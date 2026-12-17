"use client";

import { useTranslations } from "next-intl";
import { useId } from "react";

type DataSaverToggleProps = { enabled: boolean; onChange: (enabled: boolean) => void };

/** L'interrupteur « Mode économie de données ». */
export function DataSaverToggle({ enabled, onChange }: DataSaverToggleProps) {
  const t = useTranslations("map.saver");
  const id = useId();

  return (
    <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border border-border bg-surface p-3">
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
          {t("label")}
        </span>
        <span id={`${id}-hint`} className="text-caption text-gray">
          {t("hint")}
        </span>
      </span>
    </label>
  );
}
