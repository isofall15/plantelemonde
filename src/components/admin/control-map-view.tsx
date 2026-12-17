"use client";

import "leaflet/dist/leaflet.css";

import { Circle, CircleMarker, MapContainer, TileLayer } from "react-leaflet";

export type ControlMapViewProps = {
  latitude: number;
  longitude: number;
  /** Rayon d'incertitude annoncé par le GPS, en mètres. */
  accuracyM: number | null;
};

const attribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

export default function ControlMapView({ latitude, longitude, accuracyM }: ControlMapViewProps) {
  const center: [number, number] = [latitude, longitude];

  return (
    <MapContainer center={center} zoom={15} scrollWheelZoom={false} className="h-64 w-full">
      <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" attribution={attribution} />
      {accuracyM !== null && (
        <Circle center={center} radius={accuracyM} interactive={false} pathOptions={{ className: "fill-primary stroke-primary", weight: 1 }} />
      )}
      <CircleMarker center={center} radius={9} interactive={false} pathOptions={{ className: "fill-accent stroke-dark", weight: 2, fillOpacity: 0.9 }} />
    </MapContainer>
  );
}
