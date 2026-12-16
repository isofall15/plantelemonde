// Prépare la photo choisie avant tout envoi : position lue, puis compression.

import { plantationLimits } from "@/constants/limits";
import type { Coordinates } from "@/lib/geolocation/plantation-checks";
import { findJpegExif, readGpsLocation } from "@/lib/images/exif";

import type { CompressionReply } from "./compress-photo.worker";
import { compressPixels, UnreadablePhotoError, type Compressed, type Size } from "./photo-pixels";

/** Au-delà, le fichier n'est même pas ouvert : le décoder pourrait faire tomber le navigateur. */
export const MAX_INPUT_BYTES = 25 * 1024 * 1024;
/** L'EXIF d'un JPEG est en tête de fichier : inutile de lire la suite. */
const EXIF_HEAD_BYTES = 256 * 1024;

export type PreparedPhoto = Size & {
  blob: Blob;
  /** Poids du fichier choisi, pour montrer ce que la compression a épargné. */
  originalBytes: number;
  /** Position inscrite dans la photo d'origine, ou `null`. */
  location: Coordinates | null;
};

export type PreparationResult =
  | { ok: true; photo: PreparedPhoto }
  | { ok: false; reason: "tooHeavy" | "unreadable" };

function compressInWorker(file: Blob): Promise<Compressed> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./compress-photo.worker.ts", import.meta.url));
    worker.onmessage = (event: MessageEvent<CompressionReply>) => {
      worker.terminate();
      const reply = event.data;
      if (reply.ok) resolve(reply.compressed);
      else reject(reply.unreadable ? new UnreadablePhotoError() : new Error("compression en panne dans le worker"));
    };
    worker.onerror = () => {
      worker.terminate();
      reject(new Error("worker indisponible"));
    };
    worker.postMessage(file);
  });
}

/** Dans un worker quand le navigateur le permet, dans la page sinon. */
export async function compress(file: Blob): Promise<Compressed> {
  if (typeof Worker === "function" && typeof OffscreenCanvas === "function") {
    try {
      return await compressInWorker(file);
    } catch (error) {
      if (error instanceof UnreadablePhotoError) throw error;
      // Worker refusé ou en panne : la page fait le travail elle-même.
    }
  }
  return compressPixels(file);
}

async function locationOf(file: Blob): Promise<Coordinates | null> {
  try {
    const head = new Uint8Array(await file.slice(0, EXIF_HEAD_BYTES).arrayBuffer());
    const exif = findJpegExif(head);
    return exif ? readGpsLocation(exif) : null;
  } catch {
    // Un fichier illisible ici le sera aussi à la compression, qui le dira.
    return null;
  }
}

export async function preparePhoto(file: Blob): Promise<PreparationResult> {
  if (file.size > MAX_INPUT_BYTES) return { ok: false, reason: "tooHeavy" };

  const location = await locationOf(file);
  let compressed: Compressed;
  try {
    compressed = await compress(file);
  } catch {
    return { ok: false, reason: "unreadable" };
  }
  if (compressed.blob.size > plantationLimits.photoMaxBytes) return { ok: false, reason: "tooHeavy" };

  return { ok: true, photo: { ...compressed, originalBytes: file.size, location } };
}
