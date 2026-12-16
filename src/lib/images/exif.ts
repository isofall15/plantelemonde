import "server-only";

import type { Coordinates } from "@/lib/geolocation/plantation-checks";

// Lecture de la seule position GPS d'un bloc EXIF (un fichier TIFF : des répertoires d'étiquettes
// de 12 octets). Elle sert au contrôle de cohérence, puis le ré-encodage efface le bloc entier.

const GPS_DIRECTORY = 0x8825;
const LATITUDE_REF = 1;
const LATITUDE = 2;
const LONGITUDE_REF = 3;
const LONGITUDE = 4;
const RATIONAL = 5;

export function readGpsLocation(exif: Uint8Array): Coordinates | null {
  try {
    return parse(new DataView(exif.buffer, exif.byteOffset, exif.byteLength));
  } catch {
    // Une position d'étiquette hors du bloc : EXIF abîmé ou forgé, il n'y a rien à en tirer.
    return null;
  }
}

function parse(view: DataView): Coordinates | null {
  // Le bloc commence le plus souvent par « Exif\0\0 », avant l'en-tête TIFF.
  const base = view.getUint32(0) === 0x45786966 ? 6 : 0;
  const order = view.getUint16(base);
  if (order !== 0x4949 && order !== 0x4d4d) return null;
  const little = order === 0x4949;
  if (view.getUint16(base + 2, little) !== 42) return null;

  const find = (directory: number, tag: number): number | null => {
    const count = view.getUint16(directory, little);
    for (let index = 0; index < count; index++) {
      const entry = directory + 2 + index * 12;
      if (view.getUint16(entry, little) === tag) return entry;
    }
    return null;
  };

  const pointer = find(base + view.getUint32(base + 4, little), GPS_DIRECTORY);
  if (pointer === null) return null;
  const gps = base + view.getUint32(pointer + 8, little);

  const hemisphere = (tag: number, positive: string, negative: string): 1 | -1 | null => {
    const entry = find(gps, tag);
    if (entry === null) return null;
    const letter = String.fromCharCode(view.getUint8(entry + 8));
    return letter === positive ? 1 : letter === negative ? -1 : null;
  };

  /** Degrés, minutes et secondes, chacun en numérateur et dénominateur. */
  const angle = (tag: number): number | null => {
    const entry = find(gps, tag);
    if (entry === null || view.getUint16(entry + 2, little) !== RATIONAL || view.getUint32(entry + 4, little) !== 3) {
      return null;
    }
    const values = base + view.getUint32(entry + 8, little);
    let degrees = 0;
    for (let part = 0; part < 3; part++) {
      const denominator = view.getUint32(values + part * 8 + 4, little);
      if (denominator === 0) return null;
      degrees += view.getUint32(values + part * 8, little) / denominator / 60 ** part;
    }
    return degrees;
  };

  const north = hemisphere(LATITUDE_REF, "N", "S");
  const east = hemisphere(LONGITUDE_REF, "E", "W");
  const latitude = angle(LATITUDE);
  const longitude = angle(LONGITUDE);
  if (north === null || east === null || latitude === null || longitude === null) return null;
  if (latitude > 90 || longitude > 180) return null;
  // 0, 0 est ce qu'écrit un appareil qui n'a pas trouvé les satellites.
  if (latitude === 0 && longitude === 0) return null;

  return { latitude: north * latitude, longitude: east * longitude };
}
