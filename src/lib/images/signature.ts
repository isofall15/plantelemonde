import "server-only";

// Ce qu'est un fichier se lit dans ses octets. Ni son nom ni le Content-Type annoncé n'entrent ici.

export type ImageFormat = "jpeg" | "png" | "webp" | "avif";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const ascii = (bytes: Uint8Array, start: number) => String.fromCharCode(...bytes.subarray(start, start + 4));
const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

function isAvif(bytes: Uint8Array): boolean {
  if (bytes.length < 16 || ascii(bytes, 4) !== "ftyp") return false;
  const end = Math.min(viewOf(bytes).getUint32(0), bytes.length);
  // Marque principale en 8, version en 12, marques compatibles à partir de 16.
  const brands = [ascii(bytes, 8)];
  for (let offset = 16; offset + 4 <= end; offset += 4) brands.push(ascii(bytes, offset));
  return brands.some((brand) => brand === "avif" || brand === "avis");
}

/** Le format annoncé par les premiers octets, ou `null` si ce n'est pas une image acceptée. */
export function detectImageFormat(bytes: Uint8Array): ImageFormat | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)) return "png";
  if (bytes.length >= 12 && ascii(bytes, 0) === "RIFF" && ascii(bytes, 8) === "WEBP") return "webp";
  if (isAvif(bytes)) return "avif";
  return null;
}

/** Position qui suit le marqueur de fin d'un JPEG, ou -1 s'il n'est jamais atteint. */
function jpegEnd(bytes: Uint8Array): number {
  let offset = 2;
  while (offset + 1 < bytes.length) {
    if (bytes[offset] !== 0xff) return -1;
    const marker = bytes[offset + 1]!;
    if (marker === 0xff) {
      offset += 1; // octet de remplissage
      continue;
    }
    if (marker === 0xd9) return offset + 2;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2; // marqueurs sans contenu
      continue;
    }
    if (offset + 3 >= bytes.length) return -1;
    const length = (bytes[offset + 2]! << 8) | bytes[offset + 3]!;
    if (length < 2) return -1;
    offset += 2 + length;

    if (marker === 0xda) {
      // Après un SOS viennent les données de l'image, jusqu'au prochain vrai marqueur : FF00 est
      // un octet de données, FFD0 à FFD7 des points de reprise.
      while (offset + 1 < bytes.length) {
        const next = bytes[offset + 1]!;
        if (bytes[offset] === 0xff && next !== 0x00 && !(next >= 0xd0 && next <= 0xd7)) break;
        offset += 1;
      }
    }
  }
  return -1;
}

/** Position qui suit le bloc IEND d'un PNG, ou -1. */
function pngEnd(bytes: Uint8Array): number {
  const view = viewOf(bytes);
  let offset = PNG_SIGNATURE.length;
  while (offset + 12 <= bytes.length) {
    const next = offset + 12 + view.getUint32(offset);
    if (ascii(bytes, offset + 4) === "IEND") return next;
    offset = next;
  }
  return -1;
}

function isWholeWebp(bytes: Uint8Array): boolean {
  const size = viewOf(bytes).getUint32(4, true);
  return bytes.length === 8 + size || (size % 2 === 1 && bytes.length === 9 + size);
}

const avifBoxes = new Set(["ftyp", "meta", "mdat", "free", "skip", "moov"]);

function isWholeAvif(bytes: Uint8Array): boolean {
  const view = viewOf(bytes);
  let offset = 0;
  while (offset < bytes.length) {
    if (offset + 8 > bytes.length || !avifBoxes.has(ascii(bytes, offset + 4))) return false;
    let size = view.getUint32(offset);
    if (size === 1) {
      // Taille sur 64 bits, après le type.
      if (offset + 16 > bytes.length || view.getUint32(offset + 8) !== 0) return false;
      size = view.getUint32(offset + 12);
      if (size < 16) return false;
    } else if (size < 8) {
      // 0 voudrait dire « jusqu'à la fin du fichier », quoi qu'il y ait derrière.
      return false;
    }
    offset += size;
  }
  return offset === bytes.length;
}

/**
 * Le fichier est-il cette image et rien d'autre ? Faux s'il est tronqué, et faux s'il reste des
 * octets après la fin de l'image : c'est là qu'un fichier polyglotte cache sa seconde nature
 * (une archive, une page, un script).
 */
export function isWholeImage(bytes: Uint8Array, format: ImageFormat): boolean {
  switch (format) {
    case "jpeg":
      return jpegEnd(bytes) === bytes.length;
    case "png":
      return pngEnd(bytes) === bytes.length;
    case "webp":
      return isWholeWebp(bytes);
    case "avif":
      return isWholeAvif(bytes);
  }
}
