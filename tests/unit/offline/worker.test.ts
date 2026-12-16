// Le worker de compression : une photo entre, une réponse sort, même en cas d'échec.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { UnreadablePhotoError } from "@/lib/offline/photo-pixels";

const compressPixels = vi.hoisted(() => vi.fn());

vi.mock("@/lib/offline/photo-pixels", async (original) => ({
  ...(await original<typeof import("@/lib/offline/photo-pixels")>()),
  compressPixels,
}));

const postMessage = vi.fn();
const scope: { onmessage?: (event: { data: Blob }) => Promise<void>; postMessage: typeof postMessage } = { postMessage };
const file = new Blob(["photo"]);

beforeEach(async () => {
  vi.resetModules();
  vi.stubGlobal("self", scope);
  await import("@/lib/offline/compress-photo.worker");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("worker de compression", () => {
  it("rend la photo compressée", async () => {
    const compressed = { blob: new Blob(), width: 1280, height: 960 };
    compressPixels.mockResolvedValue(compressed);

    await scope.onmessage!({ data: file });

    expect(compressPixels).toHaveBeenCalledWith(file);
    expect(postMessage).toHaveBeenCalledExactlyOnceWith({ ok: true, compressed });
  });

  it("dit qu'une photo est illisible", async () => {
    // Après `resetModules`, la classe que le worker connaît est celle du module rechargé.
    const pixels = await import("@/lib/offline/photo-pixels");
    compressPixels.mockRejectedValue(new pixels.UnreadablePhotoError());

    await scope.onmessage!({ data: file });

    expect(postMessage).toHaveBeenCalledExactlyOnceWith({ ok: false, unreadable: true });
  });

  it("distingue une panne d'une photo illisible", async () => {
    compressPixels.mockRejectedValue(new Error("canvas indisponible"));

    await scope.onmessage!({ data: file });

    expect(postMessage).toHaveBeenCalledExactlyOnceWith({ ok: false, unreadable: false });
    expect(new UnreadablePhotoError().name).toBe("UnreadablePhotoError");
  });
});
