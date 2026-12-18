import { plantationLimits } from "@/constants/limits";

import type { CardPhoto } from "./types";

type PhotoRow = {
  thumbnailPath: string;
  mediumPath: string;
  /** Dimensions de la variante moyenne : la miniature a les mêmes proportions. */
  width: number;
  height: number;
  color: string | null;
};

/**
 * La photo d'une carte, avec ses deux variantes. Une photo plus étroite que la variante n'est pas
 * agrandie : la variante garde alors la largeur de la photo.
 */
export function cardPhoto(row: PhotoRow, publicUrl: (path: string) => string): CardPhoto {
  const mediumWidth = Math.min(plantationLimits.mediumWidth, row.width);
  const thumbnailWidth = Math.min(plantationLimits.thumbnailWidth, row.width);
  return {
    thumbnail: { src: publicUrl(row.thumbnailPath), width: thumbnailWidth },
    medium: { src: publicUrl(row.mediumPath), width: mediumWidth },
    width: thumbnailWidth,
    height: Math.max(1, Math.round((thumbnailWidth * row.height) / row.width)),
    color: row.color,
  };
}

/**
 * Les variantes d'une photo, dans la forme du `srcset` de `MediaFrame`. Deux variantes de même
 * largeur (photo étroite) feraient deux candidats identiques : on n'en garde qu'une.
 */
export function photoVariants(photo: CardPhoto): { src: string; width: number }[] {
  return photo.thumbnail.width === photo.medium.width ? [photo.thumbnail] : [photo.thumbnail, photo.medium];
}
