// Fait la compression hors du thread principal : sur un téléphone d'entrée de gamme, la page
// resterait figée plusieurs secondes.
import { compressPixels, UnreadablePhotoError, type Compressed } from "./photo-pixels";

export type CompressionReply = { ok: true; compressed: Compressed } | { ok: false; unreadable: boolean };

const scope = self as unknown as {
  onmessage: (event: MessageEvent<Blob>) => Promise<void>;
  postMessage: (reply: CompressionReply) => void;
};

scope.onmessage = async (event) => {
  try {
    scope.postMessage({ ok: true, compressed: await compressPixels(event.data) });
  } catch (error) {
    scope.postMessage({ ok: false, unreadable: error instanceof UnreadablePhotoError });
  }
};
