import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ClientMessages } from "@/components/layout/client-messages";
import fr from "@/i18n/messages/fr.json";
import { previewLocales } from "@/i18n/locales";
import { initLocale, layoutLocale } from "@/i18n/server";

const setRequestLocale = vi.hoisted(() => vi.fn());

vi.mock("next-intl/server", () => ({
  setRequestLocale,
  getMessages: async () => fr,
  getRequestConfig: (config: unknown) => config,
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

describe("initLocale", () => {
  beforeEach(() => {
    setRequestLocale.mockClear();
  });

  it.each(["fr", "en"])("accepte %s et la déclare à next-intl", async (locale) => {
    await expect(initLocale(Promise.resolve({ locale }))).resolves.toBe(locale);
    expect(setRequestLocale).toHaveBeenCalledWith(locale);
  });

  // Les brouillons non publiés sont refusés comme une langue inconnue.
  it.each(["de", ...previewLocales, "FR", ""])("refuse %j par une page introuvable", async (locale) => {
    await expect(initLocale(Promise.resolve({ locale }))).rejects.toThrow("NEXT_NOT_FOUND");
    expect(setRequestLocale).not.toHaveBeenCalled();
  });
});

describe("layoutLocale", () => {
  beforeEach(() => {
    setRequestLocale.mockClear();
  });

  it("garde la langue de l'adresse", async () => {
    await expect(layoutLocale(Promise.resolve({ locale: "en" }))).resolves.toBe("en");
    expect(setRequestLocale).toHaveBeenCalledWith("en");
  });

  // `/nimporte.php` échappe au proxy : la mise en page reste, pour que la page « introuvable » soit
  // la nôtre et non celle, anglaise, de Next.js. La page, elle, refuse toujours cette adresse.
  it.each(["nimporte.php", "de", ""])("garde la mise en page en français pour %j", async (locale) => {
    await expect(layoutLocale(Promise.resolve({ locale }))).resolves.toBe("fr");
    expect(setRequestLocale).toHaveBeenCalledWith("fr");
  });
});

describe("ClientMessages", () => {
  it("ne transmet au navigateur que les espaces de noms déclarés", async () => {
    const element = (await ClientMessages({ namespaces: ["a11y"], children: null })) as ReactElement<{
      messages: object;
    }>;

    expect(element.props.messages).toEqual({ a11y: fr.a11y });
  });
});

// Une traduction en préparation peut être en retard d'une clé : la page ne doit pas montrer son nom.
describe("messages d'une langue en préparation", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.doUnmock("@/i18n/messages/ar.json");
    vi.resetModules();
  });

  it("prennent en français ce qui leur manque", async () => {
    vi.stubEnv("NEXT_PUBLIC_I18N_PREVIEW_DRAFTS", "1");
    vi.resetModules();
    vi.doMock("@/i18n/messages/ar.json", () => ({ default: { about: { title: "من نحن" } } }));
    const request = (await import("@/i18n/request")).default as unknown as (args: {
      requestLocale: Promise<string>;
    }) => Promise<{ locale: string; messages: typeof fr }>;

    const served = await request({ requestLocale: Promise.resolve("ar") });

    expect(served.locale).toBe("ar");
    expect(served.messages.about.title).toBe("من نحن");
    expect(served.messages.home).toEqual(fr.home);
  });
});
