import { render, screen } from "@testing-library/react";
import { createTranslator } from "next-intl";
import { expect, it, vi } from "vitest";

import HomePage from "@/app/[locale]/page";
import { SITE_NAME } from "@/constants/site";
import type { Locale } from "@/i18n/locales";
import en from "@/i18n/messages/en.json";
import fr from "@/i18n/messages/fr.json";

const request = vi.hoisted(() => ({ locale: "" }));

vi.mock("next-intl/server", () => ({
  setRequestLocale: (locale: string) => {
    request.locale = locale;
  },
  getTranslations: async (namespace: "home" | "a11y") =>
    createTranslator({ locale: request.locale as Locale, messages: request.locale === "en" ? en : fr, namespace }),
}));

// Le sélecteur dépend du routeur : il a ses propres tests.
vi.mock("@/components/layout/language-switcher", () => ({
  LanguageSwitcher: ({ label }: { label: string }) => <nav aria-label={label} />,
}));

const renderHomePage = async (locale: Locale) =>
  render(await HomePage({ params: Promise.resolve({ locale }), searchParams: Promise.resolve({}) }));

it("la page d'accueil provisoire affiche le nom de la plateforme", async () => {
  await renderHomePage("fr");
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(SITE_NAME);
});

it.each([
  ["fr", fr.home.slogan, fr.home.signature, "Choisir la langue"],
  ["en", en.home.slogan, en.home.signature, "Choose a language"],
] as const)("elle est traduite en %s", async (locale, slogan, signature, switcherLabel) => {
  await renderHomePage(locale);

  expect(screen.getByText(slogan)).toBeInTheDocument();
  expect(screen.getByText(signature)).toBeInTheDocument();
  expect(screen.getByRole("navigation", { name: switcherLabel })).toBeInTheDocument();
});

it("elle déclare sa langue à next-intl avant de traduire, pour rester statique", async () => {
  request.locale = "";
  await renderHomePage("en");
  expect(request.locale).toBe("en");
});
