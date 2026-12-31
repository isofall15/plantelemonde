import { render, screen } from "@testing-library/react";
import { createTranslator, NextIntlClientProvider } from "next-intl";
import type { ComponentProps, ComponentType } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import * as AdminPage from "@/app/[locale]/(admin)/admin/page";
import * as AdminLayout from "@/app/[locale]/(admin)/layout";
import * as DashboardPage from "@/app/[locale]/(dashboard)/dashboard/page";
import * as DashboardLayout from "@/app/[locale]/(dashboard)/layout";
import * as PlantLayout from "@/app/[locale]/planter/layout";
import * as PlantPage from "@/app/[locale]/planter/page";
import { features } from "@/constants/features";
import type { Locale } from "@/i18n/locales";
import { routing } from "@/i18n/routing";

import { messages } from "./helpers/render-with-intl";

const request = vi.hoisted(() => ({ locale: "" }));
// La garde elle-même est testée dans auth/auth.test.ts : ici, on vérifie qu'elle est appelée.
const guardPage = vi.hoisted(() => vi.fn(async () => ({ id: "awa" })));

vi.mock("@/lib/auth/page-guard", () => ({ guardPage }));

// L'espace personnel est construit : ce qu'il affiche a ses propres tests (dashboard/).
vi.mock("@/services/dashboard/overview", () => ({
  getOverview: async () => ({
    firstName: "Awa",
    counts: { pending: 0, approved: 0, rejected: 0, flagged: 0 },
    latest: [],
    notifications: { items: [], unread: 0 },
  }),
}));
vi.mock("@/services/dashboard/actions", () => ({}));
// L'administration est construite elle aussi : ses écrans ont leurs propres tests (admin/).
vi.mock("@/services/admin/access", () => ({ isStaff: () => false, isAdmin: () => false }));
vi.mock("@/services/admin/overview", () => ({
  getAdminOverview: async () => ({
    trees: { pending: 0, approved: 0, rejected: 0, flagged: 0 },
    users: 0,
    countries: 0,
    latest: [],
  }),
}));
const permanentRedirect = vi.hoisted(() => vi.fn());
vi.mock("@/i18n/navigation", () => ({
  permanentRedirect,
  Link: ({ href, ...props }: Omit<ComponentProps<"a">, "href"> & { href: unknown }) => (
    <a href={typeof href === "string" ? href : "#"} {...props} />
  ),
}));

// La page « Planter » est construite : son assistant a ses propres tests (plantations/).
vi.mock("@/services/plantations/planter", () => ({
  getPlanter: async () => ({ name: "Awa Diatta", countryCode: "SN" }),
}));
vi.mock("@/components/plantations/plant-wizard", () => ({ PlantWizard: () => null }));
vi.mock("@/components/layout/client-messages", () => ({
  ClientMessages: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: () => {},
  permanentRedirect: () => {},
}));

vi.mock("next-intl/server", () => ({
  setRequestLocale: (locale: string) => {
    request.locale = locale;
  },
  getTranslations: async (options: "pages" | { locale: "fr" | "en"; namespace?: "pages" | "seo" }) => {
    const locale = typeof options === "string" ? (request.locale as "fr" | "en") : options.locale;
    const namespace = typeof options === "string" ? options : options.namespace;
    return createTranslator({ locale, messages: messages[locale], namespace });
  },
}));

type PageModule = {
  default: (props: { params: Promise<{ locale: string }> }) => Promise<React.ReactNode>;
  generateMetadata: (props: { params: Promise<{ locale: string }> }) => Promise<{
    title?: unknown;
    description?: unknown;
  }>;
};

// La liste des boutiques n'existe pas : leurs produits sont tous dans la marketplace.
const gated = [["boutique", "/marketplace"]] as const;

const load = async (segment: string) =>
  (await import(`../../src/app/[locale]/${segment}/page.tsx`)) as PageModule;

const props = (locale: Locale) => ({ params: Promise.resolve({ locale }) });

async function renderPage(segment: string, locale: Locale) {
  const Page = (await load(segment)).default as unknown as ComponentType;
  const element = await (Page as unknown as PageModule["default"])(props(locale));
  return render(element);
}

describe("pages provisoires", () => {
  it("couvrent toutes les adresses déclarées, hormis les pages déjà construites", () => {
    // « Planter » (testée plus bas, avec les zones privées) et les pages d'authentification (testées
    // dans auth/pages.test.tsx).
    const built = new Set([
      // L'accueil et les pages publiques (testés dans public/).
      "/",
      "/a-propos",
      "/partenaires",
      "/contact",
      "/mentions-legales",
      "/politique-de-confidentialite",
      // Les dons : la page, le retour du paiement, le reçu et « mes dons » (testés dans payments/).
      "/sponsoring",
      "/sponsoring/retour",
      "/sponsoring/recu",
      "/dashboard/sponsoring",
      // Les pages sans réseau (testées dans offline/).
      "/hors-ligne",
      "/hors-ligne/planter",
      "/planter",
      "/connexion",
      "/inscription",
      "/verification",
      "/mot-de-passe-oublie",
      "/reinitialiser-mot-de-passe",
      // L'espace personnel (testé plus bas, avec les zones privées, et dans dashboard/).
      "/dashboard",
      "/dashboard/plantations",
      "/dashboard/plantations/[id]",
      "/dashboard/plantations/[id]/corriger",
      "/dashboard/parametres",
      "/dashboard/notifications",
      "/dashboard/messages",
      "/dashboard/messages/[id]",
      // L'administration (testée plus bas, avec les zones privées, et dans admin/).
      "/admin",
      "/admin/plantations",
      "/admin/plantations/[id]",
      "/admin/signalements",
      "/admin/utilisateurs",
      "/admin/utilisateurs/[id]",
      "/admin/commentaires",
      "/admin/galerie",
      "/admin/boutiques",
      "/admin/produits",
      "/admin/contenus",
      "/admin/contenus/actualites",
      "/admin/contenus/actualites/[id]",
      "/admin/contenus/partenaires",
      "/admin/contenus/equipe",
      "/admin/contenus/pages",
      "/admin/contenus/categories",
      "/admin/finances",
      "/admin/frequentation",
      "/admin/journal",
      "/admin/parametres",
      // Les actualités publiées par l'administration.
      "/actualites",
      "/actualites/[slug]",
      "/actualites/page/[page]",
      // La carte mondiale (testée dans map/).
      "/carte",
      // Les statistiques et le classement des pays (testés dans statistics/).
      "/statistiques",
      "/statistiques/pays/[page]",
      // La galerie, ses pages numérotées et les profils publics (testés dans gallery/).
      "/galerie",
      "/galerie/page/[page]",
      // La fiche publique d'un arbre (testée dans social/).
      "/galerie/arbre/[id]",
      "/profil",
      "/profil/[id]",
      // Les boutiques (testées dans shops/) ; « /boutique » renvoie vers la marketplace (plus bas).
      "/boutique/[id]",
      "/dashboard/boutiques",
      "/dashboard/boutiques/nouvelle",
      "/dashboard/boutiques/[id]",
      // La marketplace et les produits du vendeur (testés dans products/).
      "/marketplace",
      "/marketplace/[id]",
      "/dashboard/boutiques/[id]/produits",
      "/dashboard/boutiques/[id]/produits/nouveau",
      "/dashboard/boutiques/[id]/produits/[productId]",
    ]);
    const declared = Object.keys(routing.pathnames).filter((path) => !built.has(path));

    expect(gated.map(([segment]) => `/${segment}`).sort()).toEqual(declared.sort());
  });

  describe.each(gated)("%s, qui renvoie vers %s", (segment, target) => {
    const flags = features as { marketplace: boolean };

    afterEach(() => {
      flags.marketplace = true;
    });

    it("répond « introuvable » quand la fonctionnalité est éteinte", async () => {
      flags.marketplace = false;

      await expect(renderPage(segment, "fr")).rejects.toThrow("NEXT_NOT_FOUND");
    });

    it.each(["fr", "en"] as const)("renvoie pour de bon, en %s, dès que la fonctionnalité est allumée", async (locale) => {
      flags.marketplace = true;

      await renderPage(segment, locale);

      expect(permanentRedirect).toHaveBeenCalledExactlyOnceWith({ href: target, locale });
      permanentRedirect.mockClear();
    });
  });
});

describe.each([
  { area: "/dashboard", key: "dashboard", layout: DashboardLayout, page: DashboardPage },
  { area: "/admin", key: "admin", layout: AdminLayout, page: AdminPage },
  { area: "/planter", key: "plant", layout: PlantLayout, page: PlantPage },
] as const)("zone privée $area", ({ area, key, layout, page }) => {
  afterEach(() => {
    guardPage.mockReset();
  });

  const children = "contenu privé";

  it("le layout refuse l'accès quand la garde refuse", async () => {
    guardPage.mockRejectedValue(new Error("NEXT_REDIRECT"));

    await expect(layout.default({ children, ...props("fr") })).rejects.toThrow("NEXT_REDIRECT");
  });

  it("le layout n'affiche son contenu qu'après la garde de sa zone", async () => {
    await expect(layout.default({ children, ...props("en") })).resolves.toBe(children);
    expect(guardPage).toHaveBeenCalledExactlyOnceWith(area, "en");
  });

  it("la page refuse l'accès quand la garde refuse, sans compter sur le layout", async () => {
    guardPage.mockRejectedValue(new Error("NEXT_NOT_FOUND"));

    await expect(page.default(props("fr"))).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it.each(["fr", "en"] as const)("la page s'affiche après la garde de sa zone, en %s", async (locale) => {
    render(
      <NextIntlClientProvider locale={locale} messages={messages[locale]} timeZone="UTC">
        {await page.default(props(locale))}
      </NextIntlClientProvider>,
    );

    expect(guardPage).toHaveBeenCalledExactlyOnceWith(area, locale);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(messages[locale].pages[key].title);
  });

  it.each(["fr", "en"] as const)("la page a ses métadonnées, en %s", async (locale) => {
    expect(await page.generateMetadata(props(locale))).toEqual({
      title: messages[locale].pages[key].title,
      description: messages[locale].pages[key].description,
    });
  });

  it("rien n'est rendu à l'avance ni mis en cache", () => {
    expect(layout.dynamic).toBe("force-dynamic");
    expect(page.dynamic).toBe("force-dynamic");
  });

  it("demande aux moteurs de recherche de ne pas l'indexer", () => {
    expect(layout.metadata.robots).toEqual({ index: false, follow: false });
  });
});

// L'assistant arrive après la page : plus courte que l'écran, elle laisserait voir le pied de page,
// que l'assistant repousserait sous les yeux de la personne.
describe("la page « Planter un arbre »", () => {
  it("occupe au moins un écran", async () => {
    request.locale = "fr";

    await renderPage("planter", "fr");

    expect(screen.getByRole("main")).toHaveClass("min-h-dvh");
  });
});
