import "server-only";

import sharp, { type Metadata } from "sharp";

import { avatarLimits, plantationLimits } from "@/constants/limits";
import { shopLimits } from "@/constants/shops";
import type { Coordinates } from "@/lib/geolocation/plantation-checks";
import { AppError } from "@/lib/security/errors";

import { readGpsLocation } from "./exif";
import { detectImageFormat, isWholeImage } from "./signature";

export type ProcessedPhoto = {
  /** WebP sans aucune métadonnée, 480 px de large au plus. */
  thumbnail: Buffer;
  /** WebP sans aucune métadonnée, 960 px de large au plus. */
  medium: Buffer;
  /** Dimensions de la variante moyenne, orientation corrigée. */
  width: number;
  height: number;
  /** `#rrggbb`, pour remplir l'emplacement de la photo pendant son chargement. */
  dominantColor: string;
  /** Position lue dans l'EXIF avant de l'effacer. Ne sert qu'au contrôle de cohérence. */
  location: Coordinates | null;
};

const refuse = (reason: string, cause?: unknown) =>
  new AppError("VALIDATION_FAILED", { message: reason, cause, fields: ["photo"] });

const hex = (channel: number) => Math.round(channel).toString(16).padStart(2, "0");

/** Les contrôles communs à toute image reçue : poids, signature, intégrité, dimensions. */
async function openChecked(bytes: Uint8Array, maxBytes: number) {
  if (bytes.byteLength > maxBytes) throw new AppError("PAYLOAD_TOO_LARGE");

  const format = detectImageFormat(bytes);
  if (!format) throw new AppError("UNSUPPORTED_MEDIA_TYPE", { message: "signature d'image inconnue" });
  if (!isWholeImage(bytes, format)) throw refuse("image tronquée, ou suivie d'autres données");

  // `failOn: "warning"` : une image que le décodeur ne lit qu'à moitié est refusée.
  const open = () => sharp(bytes, { failOn: "warning", limitInputPixels: plantationLimits.photoMaxPixels });

  let metadata: Metadata;
  try {
    metadata = await open().metadata();
  } catch (error) {
    throw refuse("en-tête d'image illisible, ou image trop grande", error);
  }
  const { photoMaxSide } = plantationLimits;
  if (metadata.width > photoMaxSide || metadata.height > photoMaxSide) throw refuse("dimensions trop grandes");

  return { open, metadata };
}

/**
 * Contrôle une photo reçue, puis la ré-encode. Rien du fichier d'origine n'est conservé : les
 * deux variantes sont reconstruites à partir des pixels, sans EXIF, sans GPS, sans commentaire.
 */
export async function processPhoto(bytes: Uint8Array): Promise<ProcessedPhoto> {
  const { open, metadata } = await openChecked(bytes, plantationLimits.photoMaxBytes);

  try {
    const upright = open().autoOrient();
    const [medium, thumbnail] = await Promise.all([
      upright
        .clone()
        .resize({ width: plantationLimits.mediumWidth, withoutEnlargement: true })
        .webp({ quality: 78 })
        .toBuffer({ resolveWithObject: true }),
      upright
        .clone()
        .resize({ width: plantationLimits.thumbnailWidth, withoutEnlargement: true })
        .webp({ quality: 72 })
        .toBuffer(),
    ]);
    const { dominant } = await sharp(thumbnail).stats();

    return {
      thumbnail,
      medium: medium.data,
      width: medium.info.width,
      height: medium.info.height,
      dominantColor: `#${hex(dominant.r)}${hex(dominant.g)}${hex(dominant.b)}`,
      location: metadata.exif ? readGpsLocation(metadata.exif) : null,
    };
  } catch (error) {
    throw refuse("image corrompue", error);
  }
}

/**
 * Contrôle une photo de profil comme une photo d'arbre, puis la ré-encode en un carré WebP. Elle
 * ira dans un bucket public : rien du fichier d'origine ne doit y arriver, et surtout pas sa position.
 */
export async function processAvatar(bytes: Uint8Array): Promise<Buffer> {
  const { open } = await openChecked(bytes, avatarLimits.maxBytes);

  try {
    return await open()
      .autoOrient()
      .resize(avatarLimits.size, avatarLimits.size, { fit: "cover" })
      .webp({ quality: 80 })
      .toBuffer();
  } catch (error) {
    throw refuse("image corrompue", error);
  }
}

/**
 * Contrôle un logo de boutique et le ré-encode en un carré WebP. Le logo entier est gardé, sur
 * fond blanc : rogner couperait le nom écrit dessus. Aucune métadonnée ne passe.
 */
export async function processLogo(bytes: Uint8Array): Promise<Buffer> {
  const { open } = await openChecked(bytes, shopLimits.logoMaxBytes);
  const white = { r: 255, g: 255, b: 255, alpha: 1 };

  try {
    return await open()
      .autoOrient()
      .resize(shopLimits.logoSize, shopLimits.logoSize, { fit: "contain", background: white })
      .flatten({ background: white })
      .webp({ quality: 85 })
      .toBuffer();
  } catch (error) {
    throw refuse("image corrompue", error);
  }
}
