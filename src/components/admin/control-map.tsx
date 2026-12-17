"use client";

import { Map as MapIcon } from "lucide-react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/ui/button";

import type { ControlMapViewProps } from "./control-map-view";

function Loading() {
  const t = useTranslations("admin.review.position");
  return (
    <p role="status" className="flex h-64 items-center justify-center rounded-lg bg-primary-soft text-body text-primary">
      {t("loading")}
    </p>
  );
}

const ControlMapView = dynamic(() => import("./control-map-view"), { ssr: false, loading: Loading });

/**
 * La position déclarée sur une carte. Leaflet et les tuiles ne sont chargés qu'à la demande : les
 * demander dit à OpenStreetMap quelle zone est regardée.
 */
export function ControlMap(props: ControlMapViewProps) {
  const t = useTranslations("admin.review.position");
  const [shown, setShown] = useState(false);

  if (!shown) {
    return (
      <div className="flex flex-col gap-2">
        <Button variant="secondary" icon={MapIcon} onClick={() => setShown(true)} className="px-4">
          {t("showMap")}
        </Button>
        <p className="text-caption text-gray">{t("mapHint")}</p>
      </div>
    );
  }

  return (
    // `isolate` : les niveaux de Leaflet (jusqu'à 1000) restent sous l'en-tête et les boîtes de dialogue.
    <div role="group" aria-label={t("mapLabel")} className="isolate overflow-hidden rounded-lg border border-border">
      <ControlMapView {...props} />
    </div>
  );
}
