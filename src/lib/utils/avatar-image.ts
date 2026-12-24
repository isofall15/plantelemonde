// Préparation d'une photo de profil ou d'un logo dans le navigateur : mise au carré et réduite
// avant l'envoi, pour qu'une photo de 8 Mo ne traverse pas une connexion lente. Un confort : le
// serveur contrôle et ré-encode ce qu'il reçoit.

import { avatarLimits } from "@/constants/limits";
import { shopLimits } from "@/constants/shops";

function encode(canvas: HTMLCanvasElement, type: string): Promise<Blob | null> {
  // Un navigateur qui ne sait pas écrire ce format rend du PNG : on le traite comme un refus.
  return new Promise((done) => canvas.toBlob((blob) => done(blob?.type === type ? blob : null), type, 0.8));
}

/** `cover` remplit le carré en rognant ; `contain` garde l'image entière, sur fond blanc. */
async function squareImage(file: Blob, size: number, fit: "cover" | "contain"): Promise<Blob | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return null;
  }

  try {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext("2d");
    if (!context) return null;

    // Le JPEG n'a pas de transparence : sans fond, une image détourée deviendrait noire.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, size, size);
    context.imageSmoothingQuality = "high";
    if (fit === "cover") {
      const side = Math.min(bitmap.width, bitmap.height);
      context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
    } else {
      const scale = size / Math.max(bitmap.width, bitmap.height);
      const width = bitmap.width * scale;
      const height = bitmap.height * scale;
      context.drawImage(bitmap, (size - width) / 2, (size - height) / 2, width, height);
    }

    return (await encode(canvas, "image/webp")) ?? (await encode(canvas, "image/jpeg"));
  } finally {
    bitmap.close();
  }
}

/** La photo en un carré de 256 px, WebP ou à défaut JPEG, ou `null` si elle est illisible. */
export const squareAvatar = (file: Blob) => squareImage(file, avatarLimits.size, "cover");

/** Le logo entier dans un carré : un nom écrit dessus ne doit pas être rogné. */
export const squareLogo = (file: Blob) => squareImage(file, shopLimits.logoSize, "contain");
