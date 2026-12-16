// @vitest-environment node
// Préparation d'une photo : position lue avant compression, worker quand il existe, repli sinon.
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { plantationLimits } from "@/constants/limits";
import { findJpegExif } from "@/lib/images/exif";
import { UnreadablePhotoError } from "@/lib/offline/photo-pixels";
import { compress, MAX_INPUT_BYTES, preparePhoto } from "@/lib/offline/prepare-photo";

const compressPixels = vi.hoisted(() => vi.fn());

vi.mock("@/lib/offline/photo-pixels", async (original) => ({
  ...(await original<typeof import("@/lib/offline/photo-pixels")>()),
  compressPixels,
}));

const small = { blob: new Blob([new Uint8Array(1000)], { type: "image/webp" }), width: 1280, height: 960 };

const jpeg = async (exif?: Parameters<ReturnType<typeof sharp>["withExif"]>[0]) => {
  const image = sharp({ create: { width: 8, height: 8, channels: 3, background: "#1e8232" } });
  const buffer = await (exif ? image.withExif(exif) : image).jpeg().toBuffer();
  return new Blob([new Uint8Array(buffer)], { type: "image/jpeg" });
};

beforeEach(() => {
  compressPixels.mockResolvedValue(small);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("preparePhoto", () => {
  it("lit la position inscrite dans la photo avant de la compresser", async () => {
    const file = await jpeg({
      IFD0: { Make: "AppareilDeTest" },
      IFD3: { GPSLatitudeRef: "N", GPSLatitude: "12/1 55/1 24/1", GPSLongitudeRef: "W", GPSLongitude: "16/1 44/1 35/1" },
    });

    const result = await preparePhoto(file);

    expect(result).toEqual({
      ok: true,
      photo: {
        ...small,
        originalBytes: file.size,
        location: { latitude: expect.closeTo(12.9233, 3), longitude: expect.closeTo(-16.743, 3) },
      },
    });
  });

  it.each([
    ["un JPEG sans EXIF", () => jpeg()],
    ["un JPEG avec EXIF mais sans position", () => jpeg({ IFD0: { Make: "AppareilDeTest" } })],
    ["une image d'un autre format", async () => new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])])],
  ])("%s : pas de position", async (_name, make) => {
    const result = await preparePhoto(await make());

    expect(result).toMatchObject({ ok: true, photo: { location: null } });
  });

  it("un fichier dont le début ne se lit pas n'a pas de position", async () => {
    const file = {
      size: 10,
      slice: () => ({
        arrayBuffer: async () => {
          throw new Error("NotReadableError");
        },
      }),
    } as unknown as Blob;

    expect(await preparePhoto(file)).toMatchObject({ ok: true, photo: { location: null } });
  });

  it("au-delà de 25 Mo, refuse sans ouvrir le fichier", async () => {
    const slice = vi.fn();
    const file = { size: MAX_INPUT_BYTES + 1, slice } as unknown as Blob;

    expect(await preparePhoto(file)).toEqual({ ok: false, reason: "tooHeavy" });
    expect(slice).not.toHaveBeenCalled();
    expect(compressPixels).not.toHaveBeenCalled();
  });

  it("refuse une photo qui dépasse encore la limite de l'API après compression", async () => {
    compressPixels.mockResolvedValue({
      ...small,
      blob: new Blob([new Uint8Array(plantationLimits.photoMaxBytes + 1)], { type: "image/jpeg" }),
    });

    expect(await preparePhoto(await jpeg())).toEqual({ ok: false, reason: "tooHeavy" });
  });

  it.each([
    ["illisible", new UnreadablePhotoError()],
    ["en panne", new Error("canvas indisponible")],
  ])("compression %s : « ce n'est pas une photo »", async (_name, error) => {
    compressPixels.mockRejectedValue(error);

    expect(await preparePhoto(await jpeg())).toEqual({ ok: false, reason: "unreadable" });
  });
});

describe("compress", () => {
  const file = new Blob([new Uint8Array(10)]);
  const terminate = vi.fn();

  function workerThat(act: (worker: { onmessage?: (event: { data: unknown }) => void; onerror?: () => void }) => void) {
    vi.stubGlobal("OffscreenCanvas", class {});
    vi.stubGlobal(
      "Worker",
      class {
        onmessage?: (event: { data: unknown }) => void;
        onerror?: () => void;
        terminate = terminate;
        postMessage(sent: Blob) {
          expect(sent).toBe(file);
          queueMicrotask(() => act(this));
        }
      },
    );
  }

  it("travaille dans un worker, fermé une fois la réponse reçue", async () => {
    workerThat((worker) => worker.onmessage?.({ data: { ok: true, compressed: small } }));

    expect(await compress(file)).toBe(small);
    expect(compressPixels).not.toHaveBeenCalled();
    expect(terminate).toHaveBeenCalledOnce();
  });

  it("une photo illisible dans le worker n'est pas retentée dans la page", async () => {
    workerThat((worker) => worker.onmessage?.({ data: { ok: false, unreadable: true } }));

    await expect(compress(file)).rejects.toBeInstanceOf(UnreadablePhotoError);
    expect(compressPixels).not.toHaveBeenCalled();
  });

  it("une panne dans le worker est rattrapée par la page", async () => {
    workerThat((worker) => worker.onmessage?.({ data: { ok: false, unreadable: false } }));

    expect(await compress(file)).toBe(small);
    expect(compressPixels).toHaveBeenCalledOnce();
  });

  it("un worker qui ne démarre pas est remplacé par la page", async () => {
    workerThat((worker) => worker.onerror?.());

    expect(await compress(file)).toBe(small);
    expect(terminate).toHaveBeenCalledOnce();
  });

  it.each([
    ["sans Worker", "Worker"],
    ["sans OffscreenCanvas", "OffscreenCanvas"],
  ])("%s, la page fait le travail", async (_name, missing) => {
    workerThat(() => {
      throw new Error("le worker ne devait pas servir");
    });
    vi.stubGlobal(missing, undefined);

    expect(await compress(file)).toBe(small);
    expect(compressPixels).toHaveBeenCalledWith(file);
  });
});

describe("findJpegExif", () => {
  const bytes = (...values: (number | string)[]) =>
    new Uint8Array(values.flatMap((value) => (typeof value === "string" ? [...value].map((c) => c.charCodeAt(0)) : value)));

  it("trouve le bloc EXIF après un autre segment", () => {
    const file = bytes(0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xe1, 0, 10, "Exif\0\0", 7, 8);

    expect(findJpegExif(file)).toEqual(bytes("Exif\0\0", 7, 8));
  });

  it.each([
    ["ce n'est pas un JPEG", bytes(0x89, 0x50, 0x4e, 0x47)],
    ["fichier vide", bytes()],
    ["l'image commence avant tout EXIF", bytes(0xff, 0xd8, 0xff, 0xda, 0, 2, 0xff, 0xe1, 0, 8, "Exif\0\0")],
    ["le fichier se termine", bytes(0xff, 0xd8, 0xff, 0xd9, 0, 0)],
    ["longueur de segment impossible", bytes(0xff, 0xd8, 0xff, 0xe0, 0, 1, 0, 0)],
    ["un APP1 qui porte du XMP", bytes(0xff, 0xd8, 0xff, 0xe1, 0, 7, "http:")],
    ["des octets hors segment", bytes(0xff, 0xd8, 0x00, 0x11, 0x22, 0x33)],
    ["fichier coupé", bytes(0xff, 0xd8)],
  ])("%s : null", (_name, file) => {
    expect(findJpegExif(file)).toBeNull();
  });
});
