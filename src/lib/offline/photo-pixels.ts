// Réduction et ré-encodage d'une photo avec les API du navigateur, sans bibliothèque. Ce module
// sert au worker et, quand il n'y en a pas, à la page : il ne touche au DOM que dans ce second cas.

/** Plus grand côté d'une photo envoyée, en pixels. */
export const MAX_SIDE = 1280;
/** Poids visé, en octets : une vingtaine de secondes sur une connexion à 128 kbit/s. */
export const TARGET_BYTES = 300 * 1024;
/** En dessous, on ne réduit plus : l'arbre doit rester reconnaissable par la modération. */
const MIN_SIDE = 480;
const QUALITIES = [0.8, 0.7, 0.6, 0.5] as const;

export type Size = { width: number; height: number };
export type Compressed = Size & { blob: Blob };
export type OutputType = "image/webp" | "image/jpeg";

/** Le fichier ne se laisse pas lire comme une image. */
export class UnreadablePhotoError extends Error {
  override name = "UnreadablePhotoError";
}

/** Les mêmes proportions, avec `maxSide` au plus sur le grand côté. Jamais d'agrandissement. */
export function fitWithin({ width, height }: Size, maxSide: number): Size {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * Cherche le meilleur encodage sous le poids visé : la qualité baisse d'abord, puis la taille.
 * Rend la dernière tentative si même la plus petite dépasse.
 */
export async function encodeWithinTarget(
  source: Size,
  encode: (size: Size, type: OutputType, quality: number) => Promise<Blob>,
): Promise<Compressed> {
  let type: OutputType = "image/webp";
  const attempt = async (size: Size, quality: number): Promise<Blob> => {
    const blob = await encode(size, type, quality);
    if (type === "image/jpeg" || blob.type === "image/webp") return blob;
    // Un navigateur qui ne sait pas écrire le WebP rend du PNG, sans le dire.
    type = "image/jpeg";
    return encode(size, type, quality);
  };

  let size = fitWithin(source, MAX_SIDE);
  for (;;) {
    let blob!: Blob;
    for (const quality of QUALITIES) {
      blob = await attempt(size, quality);
      if (blob.size <= TARGET_BYTES) return { blob, ...size };
    }
    const side = Math.max(size.width, size.height);
    if (side <= MIN_SIDE) return { blob, ...size };
    size = fitWithin(size, Math.max(MIN_SIDE, Math.round(side * 0.8)));
  }
}

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function paint(context: Context | null, bitmap: ImageBitmap, size: Size): void {
  if (!context) throw new Error("canvas indisponible");
  // Fond blanc : sans lui, une image transparente deviendrait noire en JPEG.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, size.width, size.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, size.width, size.height);
}

async function draw(bitmap: ImageBitmap, size: Size, type: OutputType, quality: number): Promise<Blob> {
  if (typeof OffscreenCanvas === "function") {
    const canvas = new OffscreenCanvas(size.width, size.height);
    paint(canvas.getContext("2d"), bitmap, size);
    return canvas.convertToBlob({ type, quality });
  }

  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  paint(canvas.getContext("2d"), bitmap, size);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("encodage impossible"))), type, quality);
  });
}

/** Décode la photo, la redresse d'après son orientation, puis la ré-encode sous le poids visé. */
export async function compressPixels(file: Blob): Promise<Compressed> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch (cause) {
    throw new UnreadablePhotoError("photo illisible", { cause });
  }

  try {
    return await encodeWithinTarget(bitmap, (size, type, quality) => draw(bitmap, size, type, quality));
  } finally {
    bitmap.close();
  }
}
