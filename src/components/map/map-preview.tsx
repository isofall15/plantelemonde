"use client";

import dynamic from "next/dynamic";
import { useRef } from "react";

import { useInView } from "@/hooks/use-in-view";

import { MapSkeleton } from "./map-skeleton";

const PreviewMap = dynamic(() => import("./map-preview-view"), { ssr: false, loading: MapSkeleton });

/** Un aperçu de la carte. Ni Leaflet, ni tuiles, ni arbres ne sont demandés avant qu'il entre dans l'écran. */
export function MapPreview({ locale, label }: { locale: string; label: string }) {
  const frame = useRef<HTMLDivElement>(null);
  const seen = useInView(frame);

  return (
    <div ref={frame} data-map-preview className="isolate h-64 w-full overflow-hidden rounded-lg border border-border md:h-80">
      {seen ? <PreviewMap locale={locale} label={label} /> : <MapSkeleton />}
    </div>
  );
}
