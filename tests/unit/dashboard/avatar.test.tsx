// La photo de profil dans le navigateur : sa préparation, puis le composant qui l'envoie.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AvatarEditor } from "@/components/dashboard/avatar-editor";
import messages from "@/i18n/messages/fr.json";
import { squareAvatar, squareLogo } from "@/lib/utils/avatar-image";

const t = messages.dashboard;

/** Un navigateur de papier : ce que `squareAvatar` lui demande, et les formats qu'il sait écrire. */
function fakeBrowser(options: { writes?: string[]; context?: boolean; readable?: boolean } = {}) {
  const { writes = ["image/webp", "image/jpeg"], context = true, readable = true } = options;
  const close = vi.fn();
  const drawImage = vi.fn();
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async () => {
      if (!readable) throw new Error("illisible");
      return { width: 1600, height: 1200, close };
    }),
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    (() => (context ? { fillRect: vi.fn(), drawImage, fillStyle: "", imageSmoothingQuality: "low" } : null)) as never,
  );
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done, type) => {
    // Comme un vrai navigateur : un format inconnu ressort en PNG.
    done(new Blob(["pixels"], { type: type && writes.includes(type) ? type : "image/png" }));
  });
  return { close, drawImage };
}

const file = new File(["photo"], "moi.jpg", { type: "image/jpeg" });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("préparation de la photo", () => {
  it("recadre le centre en un carré de 256 px, en WebP", async () => {
    const { drawImage, close } = fakeBrowser();

    const blob = await squareAvatar(file);

    expect(blob?.type).toBe("image/webp");
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 200, 0, 1200, 1200, 0, 0, 256, 256);
    expect(close).toHaveBeenCalledOnce();
  });

  it("passe en JPEG quand le navigateur ne sait pas écrire de WebP", async () => {
    fakeBrowser({ writes: ["image/jpeg"] });

    expect((await squareAvatar(file))?.type).toBe("image/jpeg");
  });

  it.each([
    ["une image illisible", { readable: false }],
    ["un navigateur sans canvas", { context: false }],
    ["un navigateur qui n'écrit ni WebP ni JPEG", { writes: [] }],
  ])("%s : rien", async (_name, options) => {
    fakeBrowser(options);

    expect(await squareAvatar(file)).toBeNull();
  });
});

describe("préparation d'un logo", () => {
  it("garde l'image entière au milieu d'un carré de 512 px", async () => {
    const { drawImage } = fakeBrowser();

    expect((await squareLogo(file))?.type).toBe("image/webp");
    // 1600 × 1200 tient en 512 × 384, centré.
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 64, 512, 384);
  });

  it("une image illisible : rien", async () => {
    fakeBrowser({ readable: false });

    expect(await squareLogo(file)).toBeNull();
  });
});

function show(initialUrl: string | null) {
  const { container } = render(
    <NextIntlClientProvider locale="fr" messages={messages}>
      <AvatarEditor initialUrl={initialUrl} name="Awa Diatta" />
    </NextIntlClientProvider>,
  );
  const choose = () => fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [file] } });
  return { choose };
}

const stored = "https://exemple.test/storage/v1/object/public/avatars/a/b.webp";

describe("écran de la photo de profil", () => {
  it("sans photo, ce sont les initiales de la personne qui s'affichent", () => {
    show(null);

    expect(screen.getByText("AD")).toBeTruthy();
    expect(screen.queryByRole("button", { name: t.avatar.remove })).toBeNull();
  });

  it("une photo choisie est envoyée, puis montrée", async () => {
    fakeBrowser();
    const send = vi.fn<typeof fetch>(async () => Response.json({ data: { url: stored } }));
    vi.stubGlobal("fetch", send);

    show(null).choose();

    await screen.findByText(t.avatar.saved);
    const [url, init] = send.mock.calls[0]!;
    expect(url).toBe("/api/profile/avatar");
    expect(init?.method).toBe("PUT");
    expect((init?.body as FormData).get("photo")).toBeInstanceOf(Blob);
    expect(screen.getByRole("img", { name: t.avatar.alt }).getAttribute("src")).toBe(stored);
  });

  it("une photo que le navigateur ne lit pas n'est pas envoyée", async () => {
    fakeBrowser({ readable: false });
    const send = vi.fn();
    vi.stubGlobal("fetch", send);

    show(null).choose();

    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    ["le serveur refuse", async () => Response.json({ error: { code: "VALIDATION_FAILED" } }, { status: 400 })],
    [
      "le réseau manque",
      async () => {
        throw new TypeError("Failed to fetch");
      },
    ],
  ])("%s : la personne est prévenue, rien ne change à l'écran", async (_name, respond) => {
    fakeBrowser();
    vi.stubGlobal("fetch", vi.fn<typeof fetch>(respond));

    show(null).choose();

    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(screen.getByText("AD")).toBeTruthy();
  });

  it("retirer la photo ramène les initiales", async () => {
    const send = vi.fn<typeof fetch>(async () => Response.json({ data: null }));
    vi.stubGlobal("fetch", send);
    show(stored);

    fireEvent.click(screen.getByRole("button", { name: t.avatar.remove }));

    await screen.findByText(t.avatar.removed);
    expect(send.mock.calls[0]![1]?.method).toBe("DELETE");
    expect(screen.getByText("AD")).toBeTruthy();
  });
});
