import { render, screen } from "@testing-library/react";
import { createTranslator } from "next-intl";
import type { ComponentType } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import * as AdminLayout from "@/app/[locale]/(admin)/layout";
import * as DashboardLayout from "@/app/[locale]/(dashboard)/layout";
import { features } from "@/constants/features";
import type { Locale } from "@/i18n/locales";
import { routing } from "@/i18n/routing";

import { messages } from "./helpers/render-with-intl";

const request = vi.hoisted(() => ({ locale: "" }));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

vi.mock("next-intl/server", () => ({
  setRequestLocale: (locale: string) => {
    request.locale = locale;
  },
  getTranslations: async (options: "pages" | { locale: "fr" | "en"; namespace: "pages" }) => {
    const locale = typeof options === "string" ? (request.locale as "fr" | "en") : options.locale;
    return createTranslator({ locale, messages: messages[locale], namespace: "pages" });
  },
}));

type PageModule = {
  default: (props: { params: Promise<{ locale: string }> }) => Promise<React.ReactNode>;
  generateMetadata: (props: { params: Promise<{ locale: string }> }) => Promise<{
    title?: unknown;
    description?: unknown;
  }>;
};

const pages = [
  ["planter", "plant"],
  ["carte", "map"],
  ["galerie", "gallery"],
  ["statistiques", "statistics"],
  ["partenaires", "partners"],
  ["contact", "contact"],
  ["don", "donate"],
  ["profil", "profile"],
  ["connexion", "login"],
  ["inscription", "signup"],
  ["verification", "verification"],
  ["mot-de-passe-oublie", "forgotPassword"],
  ["reinitialiser-mot-de-passe", "resetPassword"],
  ["mentions-legales", "legalNotice"],
  ["politique-de-confidentialite", "privacy"],
] as const;

const gated = [
  ["marketplace", "marketplace"],
  ["boutique", "shop"],
] as const;

const load = async (segment: string) =>
  (await import(`../../src/app/[locale]/${segment}/page.tsx`)) as PageModule;

const props = (locale: Locale) => ({ params: Promise.resolve({ locale }) });

async function renderPage(segment: string, locale: Locale) {
  const Page = (await load(segment)).default as unknown as ComponentType;
  const element = await (Page as unknown as PageModule["default"])(props(locale));
  return render(element);
}

describe("pages provisoires", () => {
  it("couvrent toutes les adresses déclarées, hormis l'accueil et « À propos »", () => {
    const declared = Object.keys(routing.pathnames).filter((path) => path !== "/" && path !== "/a-propos");

    expect([...pages, ...gated].map(([segment]) => `/${segment}`).sort()).toEqual(declared.sort());
  });

  describe.each(pages)("%s", (segment, key) => {
    it.each(["fr", "en"] as const)("a un seul titre de premier niveau, traduit en %s", async (locale) => {
      await renderPage(segment, locale);

      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(messages[locale].pages[key].title);
      expect(screen.getByText(messages[locale].pages.comingSoon)).toBeInTheDocument();
    });

    it.each(["fr", "en"] as const)("a ses métadonnées, en %s", async (locale) => {
      const { generateMetadata } = await load(segment);

      expect(await generateMetadata(props(locale))).toEqual({
        title: messages[locale].pages[key].title,
        description: messages[locale].pages[key].description,
      });
    });
  });

  describe.each(gated)("%s, dont le module n'existe pas encore", (segment, key) => {
    const flags = features as { marketplace: boolean };

    afterEach(() => {
      flags.marketplace = false;
    });

    it("répond « introuvable » tant que la fonctionnalité est éteinte", async () => {
      await expect(renderPage(segment, "fr")).rejects.toThrow("NEXT_NOT_FOUND");
    });

    it("s'affiche dès que la fonctionnalité est allumée", async () => {
      flags.marketplace = true;

      await renderPage(segment, "fr");

      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(messages.fr.pages[key].title);
    });
  });
});

describe.each([
  ["(dashboard)", DashboardLayout],
  ["(admin)", AdminLayout],
])("segment privé %s", (_name, layout) => {
  it("refuse l'accès tant que l'authentification n'est pas branchée", () => {
    expect(() => layout.default()).toThrow("NEXT_NOT_FOUND");
  });

  it("demande aux moteurs de recherche de ne pas l'indexer", () => {
    expect(layout.metadata.robots).toEqual({ index: false, follow: false });
  });
});
