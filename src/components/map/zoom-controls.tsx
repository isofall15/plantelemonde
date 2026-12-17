"use client";

import { Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";

const classes =
  "inline-flex size-12 cursor-pointer items-center justify-center rounded-md border border-border bg-surface text-primary shadow-card transition-colors hover:bg-primary-soft";

/** Les boutons de zoom, à la taille du doigt. Ceux de Leaflet font 30 px. */
export function ZoomControls({ onZoom }: { onZoom: (delta: 1 | -1) => void }) {
  const t = useTranslations("map");

  return (
    <div className="absolute start-2 top-2 z-10 flex flex-col gap-2">
      <button type="button" className={classes} aria-label={t("zoomIn")} onClick={() => onZoom(1)}>
        <Plus aria-hidden className="size-6" />
      </button>
      <button type="button" className={classes} aria-label={t("zoomOut")} onClick={() => onZoom(-1)}>
        <Minus aria-hidden className="size-6" />
      </button>
    </div>
  );
}
