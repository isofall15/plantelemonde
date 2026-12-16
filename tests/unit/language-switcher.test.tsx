import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";

import { LanguageSwitcher } from "@/components/layout/language-switcher";
import type { Locale } from "@/i18n/locales";

const url = vi.hoisted(() => ({ pathname: "/", search: "" }));

vi.mock("next/navigation", () => ({
  usePathname: () => url.pathname,
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams(url.search),
  useRouter: () => ({}),
  redirect: () => {},
  permanentRedirect: () => {},
}));

const languages = [
  { locale: "fr", label: "Français" },
  { locale: "en", label: "English" },
] as const;

function renderAt(locale: Locale, pathname: string, search = "") {
  url.pathname = pathname;
  url.search = search;
  render(
    <NextIntlClientProvider locale={locale} messages={null} timeZone="UTC">
      <LanguageSwitcher label="Choisir la langue" languages={languages} />
    </NextIntlClientProvider>,
  );
}

const href = (name: string) => screen.getByRole("link", { name }).getAttribute("href");

describe("LanguageSwitcher", () => {
  it("est une navigation nommée, avec une langue par lien", () => {
    renderAt("fr", "/fr");

    expect(screen.getByRole("navigation", { name: "Choisir la langue" })).toBeInTheDocument();
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(["Français", "English"]);
  });

  it.each([
    ["fr", "/fr", "/fr", "/en"],
    ["fr", "/fr/a-propos", "/fr/a-propos", "/en/about"],
    ["en", "/en/about", "/fr/a-propos", "/en/about"],
    ["en", "/en/map", "/fr/carte", "/en/map"],
    ["fr", "/fr/mot-de-passe-oublie", "/fr/mot-de-passe-oublie", "/en/forgot-password"],
    ["fr", "/fr/styleguide", "/fr/styleguide", "/en/styleguide"],
  ] as const)("en %s sur %s, mène à %s et à %s", (locale, pathname, french, english) => {
    renderAt(locale, pathname);

    expect(href("Français")).toBe(french);
    expect(href("English")).toBe(english);
  });

  it("conserve les paramètres de recherche, y compris répétés", () => {
    renderAt("fr", "/fr/a-propos", "source=affiche&espece=baobab&espece=manguier");

    expect(href("English")).toBe("/en/about?source=affiche&espece=baobab&espece=manguier");
    expect(href("Français")).toBe("/fr/a-propos?source=affiche&espece=baobab&espece=manguier");
  });

  it.each([
    ["fr", "/fr", "Français", "English"],
    ["en", "/en", "English", "Français"],
  ] as const)("en %s, marque %s comme langue courante", (locale, pathname, current, other) => {
    renderAt(locale, pathname);

    const currentLink = screen.getByRole("link", { name: current });
    expect(currentLink).toHaveAttribute("aria-current", "true");
    // La couleur ne porte pas seule l'information : la langue courante a aussi une coche.
    expect(currentLink.querySelector("svg")).not.toBeNull();

    const otherLink = screen.getByRole("link", { name: other });
    expect(otherLink).not.toHaveAttribute("aria-current");
    expect(otherLink.querySelector("svg")).toBeNull();
  });

  it("annonce la langue de chaque libellé et de chaque destination", () => {
    renderAt("fr", "/fr");

    for (const { locale, label } of languages) {
      const link = screen.getByRole("link", { name: label });
      expect(link).toHaveAttribute("lang", locale);
      expect(link).toHaveAttribute("hreflang", locale);
    }
  });
});
