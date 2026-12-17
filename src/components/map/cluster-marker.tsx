"use client";

import L from "leaflet";
import { useMemo } from "react";
import { Marker } from "react-leaflet";

import { markerSize, type MapMarker, type MarkerSize } from "@/lib/map/markers";
import { formatNumber } from "@/lib/utils/format";

// Du blanc sur trois verts de plus en plus foncés : chacun dépasse 4,5:1 de contraste.
const looks: Record<MarkerSize, { pixels: number; classes: string }> = {
  // 48 px au plus petit : la taille d'un doigt.
  small: { pixels: 48, classes: "bg-primary" },
  medium: { pixels: 54, classes: "bg-primary-dark" },
  large: { pixels: 60, classes: "bg-dark" },
};

// Un sapin, dessiné ici : aucune image de marqueur à télécharger.
const tree =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="size-6">' +
  '<path d="M12 22v-4"/><path d="M12 2 6 10h3l-5 8h16l-5-8h3Z"/></svg>';

function iconFor(marker: MapMarker, locale: string) {
  const trees = marker.kind === "group" ? marker.trees : marker.ids.length;
  const { pixels, classes } = looks[marker.kind === "group" ? markerSize(trees) : "small"];
  const count = formatNumber(trees, locale, { notation: "compact", maximumFractionDigits: 1 });
  const content = marker.kind === "trees" && trees === 1 ? tree : count;

  return L.divIcon({
    // Remplace la classe par défaut de Leaflet, qui dessine un carré blanc.
    className: "",
    iconSize: [pixels, pixels],
    // Caché aux lecteurs d'écran : le nom du marqueur est son `title`, qui dit aussi ce que fait un appui.
    html: `<span aria-hidden="true" data-map-marker="${marker.kind}" class="flex size-full items-center justify-center rounded-full border-2 border-surface text-caption font-semibold text-surface shadow-card ${classes}">${content}</span>`,
  });
}

type ClusterMarkerProps = {
  marker: MapMarker;
  locale: string;
  /** Nom du marqueur. Sans lui, le marqueur est un dessin : ni cliquable, ni atteignable au clavier. */
  title?: string;
  onActivate?: (marker: MapMarker) => void;
};

/** Un groupe d'arbres avec son compte, ou un arbre seul. */
export function ClusterMarker({ marker, locale, title, onActivate }: ClusterMarkerProps) {
  const icon = useMemo(() => iconFor(marker, locale), [marker, locale]);
  const handlers = useMemo(() => (onActivate ? { click: () => onActivate(marker) } : {}), [marker, onActivate]);
  const interactive = onActivate !== undefined;

  return (
    <Marker
      position={[marker.latitude, marker.longitude]}
      icon={icon}
      title={title}
      interactive={interactive}
      keyboard={interactive}
      eventHandlers={handlers}
    />
  );
}
