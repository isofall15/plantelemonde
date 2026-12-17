import { render, screen } from "@testing-library/react";
import { createTranslator } from "next-intl";
import type { ComponentProps } from "react";
import { expect, it, vi } from "vitest";

import HomePage, { generateMetadata } from "@/app/[locale]/page";
import { SITE_NAME } from "@/constants/site";
import type { Locale } from "@/i18n/locales";
import en from "@/i18n/messages/en.json";
import fr from "@/i18n/messages/fr.json";

const request = vi.hoisted(() => ({ locale: "" }));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, className, children }: Pick<ComponentProps<"a">, "className" | "children"> & { href: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));
// L'aperçu de la carte a ses propres tests (map/) : ici, on vérifie que l'accueil le propose.
vi.mock("@/components/map/map-preview", () => ({
  MapPreview: ({ locale, label }: { locale: string; label: string }) => <div data-testid="apercu" data-locale={locale} aria-label={label} />,
}));

vi.mock("next-intl/server", () => ({
  setRequestLocale: (locale: string) => {
    request.locale = locale;
  },
  getTranslations: async (options: "home" | { locale: Locale; namespace: "home" }) => {
    const locale = typeof options === "string" ? (request.locale as Locale) : options.locale;
    return createTranslator({ locale, messages: locale === "en" ? en : fr, namespace: "home" });
  },
}));

const renderHomePage = async (locale: Locale) =>
  render(await HomePage({ params: Promise.resolve({ locale }), searchParams: Promise.resolve({}) }));

it("la page d'accueil provisoire affiche le nom de la plateforme", async () => {
  await renderHomePage("fr");
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(SITE_NAME);
});

// Le sélecteur de langue vient désormais du layout : il est vérifié dans header.test.tsx et footer.test.tsx.
it.each([
  ["fr", fr.home.slogan, fr.home.signature],
  ["en", en.home.slogan, en.home.signature],
] as const)("elle est traduite en %s", async (locale, slogan, signature) => {
  await renderHomePage(locale);

  expect(screen.getByText(slogan)).toBeInTheDocument();
  expect(screen.getByText(signature)).toBeInTheDocument();
});

it.each([
  ["fr", fr.home.signature],
  ["en", en.home.signature],
] as const)("elle a sa description pour les moteurs de recherche, en %s", async (locale, signature) => {
  const metadata = await generateMetadata({ params: Promise.resolve({ locale }), searchParams: Promise.resolve({}) });

  expect(metadata).toEqual({ description: signature });
});

it("elle déclare sa langue à next-intl avant de traduire, pour rester statique", async () => {
  request.locale = "";
  await renderHomePage("en");
  expect(request.locale).toBe("en");
});

it.each([
  ["fr", fr.home.map],
  ["en", en.home.map],
] as const)("elle montre un aperçu de la carte et le chemin vers la carte complète, en %s", async (locale, map) => {
  await renderHomePage(locale);

  expect(screen.getByRole("heading", { level: 2, name: map.title })).toBeInTheDocument();
  expect(screen.getByTestId("apercu")).toHaveAttribute("data-locale", locale);
  expect(screen.getByTestId("apercu")).toHaveAttribute("aria-label", map.label);
  expect(screen.getByRole("link", { name: map.open })).toHaveAttribute("href", "/carte");
});
