"use client";

import dynamic from "next/dynamic";

import { MapSkeleton } from "./map-skeleton";

/** La carte, chargée à la demande : ni Leaflet ni sa feuille de style ne pèsent sur le reste du site. */
export const LazyMapView = dynamic(() => import("./map-view"), { ssr: false, loading: MapSkeleton });
