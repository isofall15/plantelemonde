"use client";

import "leaflet/dist/leaflet.css";

import { useEffect } from "react";
import { MapContainer, TileLayer, useMap } from "react-leaflet";

import { initialView, mapLimits, tileProvider } from "@/constants/map";
import type { MapMarker } from "@/lib/map/markers";
import type { Box, MapCommand } from "@/lib/map/types";

import { ClusterMarker } from "./cluster-marker";

const attribution = `&copy; <a href="${tileProvider.attribution.href}" target="_blank" rel="noopener noreferrer">${tileProvider.attribution.label}</a>`;

type Report = (viewport: Box, zoom: number) => void;

/**
 * Dit ce que la carte montre, au départ puis à chaque mouvement. L'écoute est posée une fois : sans
 * animation, un ordre déplace la carte pendant les effets de React, et un écouteur réinscrit à
 * chaque rendu manquerait ce mouvement.
 */
function Reporter({ onMove }: { onMove: Report }) {
  const map = useMap();
  useEffect(() => {
    const report = () => {
      const bounds = map.getBounds();
      onMove([bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()], Math.round(map.getZoom()));
    };
    report();
    map.on("moveend resize", report);
    return () => {
      map.off("moveend resize", report);
    };
  }, [map, onMove]);
  return null;
}

/** Nomme la carte pour les lecteurs d'écran : Leaflet crée l'élément qui reçoit le focus. */
function Name({ label, interactive }: { label: string; interactive: boolean }) {
  const map = useMap();
  useEffect(() => {
    const container = map.getContainer();
    container.setAttribute("role", interactive ? "application" : "img");
    container.setAttribute("aria-label", label);
  }, [map, label, interactive]);
  return null;
}

function Commander({ command }: { command: MapCommand | null }) {
  const map = useMap();
  useEffect(() => {
    if (!command) return;
    const animate = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (command.kind === "zoom") {
      map.setZoom(map.getZoom() + command.delta, { animate });
    } else if (command.kind === "point") {
      map.setView([command.latitude, command.longitude], command.zoom, { animate });
    } else {
      const [west, south, east, north] = command.box;
      map.fitBounds(
        [
          [south, west],
          [north, east],
        ],
        { animate, maxZoom: mapLimits.pointZoom + 1 },
      );
    }
  }, [map, command]);
  return null;
}

export type MapViewProps = {
  locale: string;
  /** Nom de la carte, pour les lecteurs d'écran. */
  label: string;
  /** Mode économie de données : des tuiles quatre fois moins nombreuses, agrandies. */
  saver: boolean;
  markers: readonly MapMarker[];
  onMove: Report;
  command?: MapCommand | null;
  /** Sans ces deux fonctions, la carte est un aperçu : rien ne bouge, rien ne se clique. */
  titleOf?: (marker: MapMarker) => string;
  onActivate?: (marker: MapMarker) => void;
};

/**
 * La carte Leaflet. Ne s'importe qu'à travers `LazyMapView` : Leaflet et sa feuille de style ne
 * doivent partir dans aucune autre page.
 */
export default function MapView({ locale, label, saver, markers, onMove, command = null, titleOf, onActivate }: MapViewProps) {
  const interactive = onActivate !== undefined;

  return (
    <MapContainer
      center={[initialView.latitude, initialView.longitude]}
      zoom={initialView.zoom}
      minZoom={mapLimits.minZoom}
      maxZoom={mapLimits.maxZoom}
      maxBounds={[
        [-85, -180],
        [85, 180],
      ]}
      maxBoundsViscosity={1}
      zoomControl={false}
      dragging={interactive}
      touchZoom={interactive}
      scrollWheelZoom={interactive}
      doubleClickZoom={interactive}
      boxZoom={interactive}
      keyboard={interactive}
      className="size-full"
    >
      <TileLayer
        // Ces réglages ne se changent pas sur une couche existante : on la remplace.
        key={saver ? "saver" : "full"}
        url={tileProvider.url}
        attribution={attribution}
        maxNativeZoom={tileProvider.maxNativeZoom}
        noWrap
        {...(saver ? { tileSize: 512, zoomOffset: -1, keepBuffer: 0, updateWhenIdle: true } : {})}
      />
      {markers.map((marker) => (
        <ClusterMarker
          key={marker.key}
          marker={marker}
          locale={locale}
          title={titleOf?.(marker)}
          onActivate={onActivate}
        />
      ))}
      <Name label={label} interactive={interactive} />
      <Commander command={command} />
      <Reporter onMove={onMove} />
    </MapContainer>
  );
}
