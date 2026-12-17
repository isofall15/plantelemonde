// Préparation d'une photo de profil dans le navigateur : recadrée en carré et réduite avant
// l'envoi, pour qu'une photo de 8 Mo ne traverse pas une connexion lente. Un confort : le serveur
// contrôle et ré-encode ce qu'il reçoit.

import { avatarLimits } from "@/constants/limits";

function encode(canvas: HTMLCanvasElement, type: string): Promise<Blob | null> {
  // Un navigateur qui ne sait pas écrire ce format rend du PNG : on le traite comme un refus.
  return new Promise((done) => canvas.toBlob((blob) => done(blob?.type === type ? blob : null), type, 0.8));
}

/** La photo en un carré de 256 px, WebP ou à défaut JPEG, ou `null` si elle est illisible. */
export async function squareAvatar(file: Blob): Promise<Blob | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return null;
  }

  try {
    const { size } = avatarLimits;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext("2d");
    if (!context) return null;

    // Le JPEG n'a pas de transparence : sans fond, une image détourée deviendrait noire.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, size, size);
    context.imageSmoothingQuality = "high";
    const side = Math.min(bitmap.width, bitmap.height);
    context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);

    return (await encode(canvas, "image/webp")) ?? (await encode(canvas, "image/jpeg"));
  } finally {
    bitmap.close();
  }
}
