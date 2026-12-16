// Compression d'une photo dans le navigateur : dimensions, poids visé, repli de format.
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  compressPixels,
  encodeWithinTarget,
  fitWithin,
  MAX_SIDE,
  TARGET_BYTES,
  UnreadablePhotoError,
  type OutputType,
  type Size,
} from "@/lib/offline/photo-pixels";

const blobOf = (bytes: number, type: string) => new Blob([new Uint8Array(bytes)], { type });

describe("fitWithin", () => {
  it.each([
    ["paysage", { width: 4000, height: 3000 }, { width: 1280, height: 960 }],
    ["portrait", { width: 3000, height: 4000 }, { width: 960, height: 1280 }],
    ["carré", { width: 2000, height: 2000 }, { width: 1280, height: 1280 }],
    ["déjà assez petite", { width: 800, height: 600 }, { width: 800, height: 600 }],
    ["pile à la limite", { width: 1280, height: 720 }, { width: 1280, height: 720 }],
    ["bandeau d'un pixel", { width: 20_000, height: 1 }, { width: 1280, height: 1 }],
  ])("%s", (_name, source, expected) => {
    expect(fitWithin(source, MAX_SIDE)).toEqual(expected);
  });
});

describe("encodeWithinTarget", () => {
  type Attempt = Size & { type: OutputType; quality: number };

  function encoder(weigh: (attempt: Attempt) => number, writes: (type: OutputType) => string = (type) => type) {
    const attempts: Attempt[] = [];
    return {
      attempts,
      encode: async (size: Size, type: OutputType, quality: number) => {
        const attempt = { ...size, type, quality };
        attempts.push(attempt);
        return blobOf(weigh(attempt), writes(type));
      },
    };
  }

  const photo = { width: 4000, height: 3000 };

  it("vise 300 ko au plus, et 1280 px sur le grand côté", () => {
    expect(TARGET_BYTES).toBe(300 * 1024);
    expect(MAX_SIDE).toBe(1280);
  });

  it("garde le premier essai quand il tient", async () => {
    const { attempts, encode } = encoder(() => 100_000);

    const result = await encodeWithinTarget(photo, encode);

    expect(result).toMatchObject({ width: 1280, height: 960 });
    expect(result.blob.type).toBe("image/webp");
    expect(attempts).toEqual([{ width: 1280, height: 960, type: "image/webp", quality: 0.8 }]);
  });

  it("le poids visé lui-même est accepté", async () => {
    const { attempts, encode } = encoder(() => TARGET_BYTES);

    await encodeWithinTarget(photo, encode);

    expect(attempts).toHaveLength(1);
  });

  it("baisse la qualité avant de réduire la taille", async () => {
    const { attempts, encode } = encoder(({ quality }) => (quality <= 0.6 ? 250_000 : 400_000));

    const result = await encodeWithinTarget(photo, encode);

    expect(result).toMatchObject({ width: 1280, height: 960 });
    expect(attempts.map(({ quality }) => quality)).toEqual([0.8, 0.7, 0.6]);
  });

  it("réduit la taille quand aucune qualité ne suffit", async () => {
    const { encode } = encoder(({ width }) => (width < 1280 ? 200_000 : 900_000));

    const result = await encodeWithinTarget(photo, encode);

    expect(result).toMatchObject({ width: 1024, height: 768 });
    expect(result.blob.size).toBe(200_000);
  });

  it("s'arrête à 480 px et rend le dernier essai, même trop lourd", async () => {
    const { attempts, encode } = encoder(() => 5_000_000);

    const result = await encodeWithinTarget(photo, encode);

    expect(Math.max(result.width, result.height)).toBe(480);
    expect(attempts.at(-1)).toMatchObject({ quality: 0.5 });
    expect(Math.min(...attempts.map(({ width }) => width))).toBe(480);
  });

  it("n'agrandit jamais une petite photo, même lourde", async () => {
    const { attempts, encode } = encoder(() => 5_000_000);

    const result = await encodeWithinTarget({ width: 400, height: 300 }, encode);

    expect(result).toMatchObject({ width: 400, height: 300 });
    expect(attempts).toHaveLength(4);
  });

  it("passe au JPEG quand le navigateur ne sait pas écrire le WebP, et n'y revient pas", async () => {
    const { attempts, encode } = encoder(
      ({ quality }) => (quality <= 0.7 ? 200_000 : 400_000),
      (type) => (type === "image/webp" ? "image/png" : type),
    );

    const result = await encodeWithinTarget(photo, encode);

    expect(result.blob.type).toBe("image/jpeg");
    expect(attempts.map(({ type, quality }) => `${type} ${quality}`)).toEqual([
      "image/webp 0.8",
      "image/jpeg 0.8",
      "image/jpeg 0.7",
    ]);
  });
});

describe("compressPixels", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const file = blobOf(10, "image/jpeg");
  const bitmap = () => ({ width: 2560, height: 1920, close: vi.fn() });
  const context = () => ({ fillStyle: "", imageSmoothingQuality: "low", fillRect: vi.fn(), drawImage: vi.fn() });

  it("redresse la photo d'après son orientation, la peint sur blanc et libère l'image décodée", async () => {
    const decoded = bitmap();
    const decode = vi.fn(async () => decoded);
    const painter = context();
    vi.stubGlobal("createImageBitmap", decode);
    vi.stubGlobal(
      "OffscreenCanvas",
      class {
        getContext = () => painter;
        convertToBlob = async ({ type }: { type: string }) => blobOf(1000, type);
      },
    );

    const result = await compressPixels(file);

    expect(decode).toHaveBeenCalledWith(file, { imageOrientation: "from-image" });
    expect(result).toMatchObject({ width: 1280, height: 960 });
    expect(painter.fillStyle).toBe("#ffffff");
    expect(painter.fillRect).toHaveBeenCalledWith(0, 0, 1280, 960);
    expect(painter.drawImage).toHaveBeenCalledWith(decoded, 0, 0, 1280, 960);
    expect(decoded.close).toHaveBeenCalledOnce();
  });

  it("un fichier que le navigateur ne décode pas est « illisible »", async () => {
    vi.stubGlobal("createImageBitmap", async () => {
      throw new Error("InvalidStateError");
    });

    await expect(compressPixels(file)).rejects.toBeInstanceOf(UnreadablePhotoError);
  });

  it("libère l'image décodée même quand l'encodage échoue", async () => {
    const decoded = bitmap();
    vi.stubGlobal("createImageBitmap", async () => decoded);
    vi.stubGlobal(
      "OffscreenCanvas",
      class {
        getContext = () => null;
      },
    );

    await expect(compressPixels(file)).rejects.toThrow("canvas indisponible");
    expect(decoded.close).toHaveBeenCalledOnce();
  });

  describe("sans OffscreenCanvas", () => {
    function domCanvas(produce: (type: string) => Blob | null) {
      const painter = context();
      const canvas = {
        width: 0,
        height: 0,
        getContext: () => painter,
        toBlob: (done: (blob: Blob | null) => void, type: string) => done(produce(type)),
      };
      vi.stubGlobal("OffscreenCanvas", undefined);
      vi.stubGlobal("createImageBitmap", async () => bitmap());
      vi.spyOn(document, "createElement").mockReturnValue(canvas as unknown as HTMLElement);
      return canvas;
    }

    it("se sert d'un canvas de la page", async () => {
      const canvas = domCanvas((type) => blobOf(1000, type));

      const result = await compressPixels(file);

      expect(result.blob.type).toBe("image/webp");
      expect(canvas).toMatchObject({ width: 1280, height: 960 });
    });

    it("un encodage qui ne rend rien est une erreur", async () => {
      domCanvas(() => null);

      await expect(compressPixels(file)).rejects.toThrow("encodage impossible");
    });
  });
});
