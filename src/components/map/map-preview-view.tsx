"use client";

import { useCallback, useMemo, useState } from "react";

import { useMapData, type MapFrame } from "@/hooks/use-map-data";
import { noFilters } from "@/lib/map/filters";
import { markersOf } from "@/lib/map/markers";
import type { Box } from "@/lib/map/types";

import MapView from "./map-view";

/** La carte miniature : toujours en mode économie de données, et sans rien à manipuler. */
export default function MapPreviewView({ locale, label }: { locale: string; label: string }) {
  const [frame, setFrame] = useState<MapFrame | null>(null);
  const { view } = useMapData(frame, noFilters, true, true);
  const markers = useMemo(() => markersOf(view), [view]);
  const onMove = useCallback((viewport: Box, zoom: number) => setFrame({ viewport, zoom }), []);

  return <MapView locale={locale} label={label} saver markers={markers} onMove={onMove} />;
}
