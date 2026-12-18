"use client";

import { RotateCw } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useMemo, useRef, useState } from "react";

import { OfflineBanner } from "@/components/layout/offline-banner";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { mapLimits } from "@/constants/map";
import { DataSaverToggle } from "@/components/layout/data-saver-toggle";
import { useDataSaver } from "@/hooks/use-data-saver";
import { useMapData, type MapFrame } from "@/hooks/use-map-data";
import { useMapFilters } from "@/hooks/use-map-filters";
import { useMapReferences } from "@/hooks/use-map-references";
import { useOnline } from "@/hooks/use-online";
import { markersOf, treesInView, type MapMarker } from "@/lib/map/markers";
import type { Box, MapCommand, MapTarget } from "@/lib/map/types";

import { LatestList } from "./latest-list";
import { LazyMapView } from "./lazy-map-view";
import { MapFilters } from "./map-filters";
import { MapSearch } from "./map-search";
import { MarkerPopup } from "./marker-popup";
import { ZoomControls } from "./zoom-controls";

/** L'arbre ou les arbres dont la fiche est ouverte, et d'où revenir en la fermant. */
function useSelection() {
  const [ids, setIds] = useState<readonly string[] | null>(null);
  const opener = useRef<HTMLElement | null>(null);

  const open = useCallback((next: readonly string[]) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setIds(next);
  }, []);
  const close = useCallback(() => {
    setIds(null);
    if (opener.current?.isConnected) opener.current.focus();
  }, []);
  return { ids, open, close };
}

function useCommands() {
  const [command, setCommand] = useState<MapCommand | null>(null);
  const counter = useRef(0);
  const go = useCallback((target: MapTarget | { kind: "zoom"; delta: 1 | -1 }) => {
    counter.current += 1;
    setCommand({ id: counter.current, ...target });
  }, []);
  return { command, go };
}

/** La carte mondiale et tout ce qui la pilote : recherche, filtres, mode économie de données, fiches. */
export function MapExplorer() {
  const t = useTranslations("map");
  const locale = useLocale();
  const [filters, setFilters] = useMapFilters();
  const [saver, setSaver] = useDataSaver();
  const online = useOnline();
  const references = useMapReferences(locale);
  const [frame, setFrame] = useState<MapFrame | null>(null);
  const { view, status, retry } = useMapData(frame, filters, saver, online);
  const selection = useSelection();
  const { command, go } = useCommands();

  const zoom = frame?.zoom ?? mapLimits.minZoom;
  const onMove = useCallback((viewport: Box, at: number) => setFrame({ viewport, zoom: at }), []);
  const markers = useMemo(() => markersOf(view), [view]);
  const open = selection.open;
  const onActivate = useCallback(
    (marker: MapMarker) => {
      if (marker.kind === "trees") return open(marker.ids);
      go({ kind: "point", latitude: marker.latitude, longitude: marker.longitude, zoom: Math.min(zoom + 2, mapLimits.maxZoom) });
    },
    [open, go, zoom],
  );
  const titleOf = useCallback(
    (marker: MapMarker) => {
      if (marker.kind === "group") return t("marker.group", { count: marker.trees });
      return marker.ids.length === 1 ? t("marker.tree") : t("marker.stack", { count: marker.ids.length });
    },
    [t],
  );
  const onZoom = useCallback((delta: 1 | -1) => go({ kind: "zoom", delta }), [go]);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
      <div className="flex min-w-0 flex-col gap-3">
        <OfflineBanner offline={!online} message={t("offline")} />
        <div className="relative" data-map data-map-status={status} data-map-saver={saver}>
          {/* `isolate` : les niveaux de Leaflet (jusqu'à 1000) restent sous l'en-tête et sous la fiche. */}
          <div className="isolate h-[60svh] min-h-80 overflow-hidden rounded-lg border border-border lg:h-[70svh]">
            <LazyMapView
              locale={locale}
              label={t("label")}
              saver={saver}
              markers={markers}
              command={command}
              titleOf={titleOf}
              onMove={onMove}
              onActivate={onActivate}
            />
          </div>
          <ZoomControls onZoom={onZoom} />
          {selection.ids && (
            <MarkerPopup key={selection.ids.join()} ids={selection.ids} saver={saver} references={references} onClose={selection.close} />
          )}
        </div>
        <div aria-live="polite" className="flex min-h-7 flex-col gap-1">
          {view && frame && status === "ready" && (
            <p className="text-body text-dark" data-map-count>
              {t("count", { count: treesInView(view, frame.viewport) })}
            </p>
          )}
          {view?.mode === "points" && view.total > view.items.length && (
            <p className="text-caption text-gray">{t("partial", { count: view.items.length })}</p>
          )}
        </div>
        {status === "error" && online && (
          <Alert variant="error" title={t("error.title")}>
            <Button variant="secondary" icon={RotateCw} onClick={retry}>
              {t("error.retry")}
            </Button>
          </Alert>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <MapSearch countries={references.countries} onGo={go} />
        <MapFilters value={filters} onChange={setFilters} references={references} />
        <DataSaverToggle label={t("saver.label")} hint={t("saver.hint")} enabled={saver} onChange={setSaver} />
        <LatestList items={view?.latest ?? []} references={references} onOpen={open} />
      </div>
    </div>
  );
}
