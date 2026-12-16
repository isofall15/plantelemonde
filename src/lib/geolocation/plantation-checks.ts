import "server-only";

import { iso1A2Code, iso1A2Codes } from "@rapideditor/country-coder";

import { plantationLimits } from "@/constants/limits";

export type Coordinates = { latitude: number; longitude: number };

/** Ce qui envoie une déclaration à vérifier par la modération. Aucun de ces cas ne la refuse. */
export type ReviewReason = "country_mismatch" | "country_unknown" | "photo_location_mismatch";

/**
 * Le point est-il dans le pays déclaré ? Les frontières sont simplifiées et certaines sont
 * disputées : une réponse négative appelle un regard humain, rien de plus. Un territoire compte
 * pour lui-même et pour l'État dont il dépend (La Réunion : RE et FR).
 */
export function countryReason(countryCode: string, point: Coordinates): ReviewReason | null {
  const codes = iso1A2Codes([point.longitude, point.latitude]);
  if (codes.length === 0) return "country_unknown";
  return codes.includes(countryCode) ? null : "country_mismatch";
}

/** Code du pays ou du territoire qui contient ce point, ou `null` en mer. */
export function countryCodeAt(point: Coordinates): string | null {
  return iso1A2Code([point.longitude, point.latitude]);
}

const EARTH_RADIUS_KM = 6371;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** Distance à vol d'oiseau, par la formule de haversine. */
export function distanceKm(from: Coordinates, to: Coordinates): number {
  const latitude = radians(to.latitude - from.latitude);
  const longitude = radians(to.longitude - from.longitude);
  const a =
    Math.sin(latitude / 2) ** 2 +
    Math.cos(radians(from.latitude)) * Math.cos(radians(to.latitude)) * Math.sin(longitude / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** La position inscrite dans la photo est-elle loin du point déclaré ? Sans position, rien à dire. */
export function photoLocationReason(point: Coordinates, photo: Coordinates | null): ReviewReason | null {
  if (!photo) return null;
  return distanceKm(point, photo) > plantationLimits.photoLocationToleranceKm ? "photo_location_mismatch" : null;
}
