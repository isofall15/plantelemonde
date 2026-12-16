import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ClientMessages } from "@/components/layout/client-messages";
import fr from "@/i18n/messages/fr.json";
import { initLocale } from "@/i18n/server";

const setRequestLocale = vi.hoisted(() => vi.fn());

vi.mock("next-intl/server", () => ({
  setRequestLocale,
  getMessages: async () => fr,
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

  it.each(["de", "ar", "FR", ""])("refuse %j par une page introuvable", async (locale) => {
    await expect(initLocale(Promise.resolve({ locale }))).rejects.toThrow("NEXT_NOT_FOUND");
    expect(setRequestLocale).not.toHaveBeenCalled();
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
