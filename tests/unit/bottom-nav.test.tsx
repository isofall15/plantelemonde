import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { BottomNav } from "@/components/layout/bottom-nav";

import { messages, renderWithIntl } from "./helpers/render-with-intl";

const url = vi.hoisted(() => ({ pathname: "/fr" }));

vi.mock("next/navigation", () => ({
  usePathname: () => url.pathname,
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({}),
  redirect: () => {},
  permanentRedirect: () => {},
}));

function renderAt(pathname: string, locale: "fr" | "en" = "fr") {
  url.pathname = pathname;
  renderWithIntl(<BottomNav />, locale);
  return screen.getByRole("navigation", { name: messages[locale].a11y.quickNavigation });
}

const current = (nav: HTMLElement) =>
  within(nav)
    .getAllByRole("link")
    .filter((link) => link.getAttribute("aria-current") === "page")
    .map((link) => link.textContent);

describe("BottomNav", () => {
  it.each([
    [
      "fr",
      [
        ["Accueil", "/fr"],
        ["Carte", "/fr/carte"],
        ["Planter", "/fr/planter"],
        ["Galerie", "/fr/galerie"],
        ["Compte", "/fr/connexion"],
      ],
    ],
    [
      "en",
      [
        ["Home", "/en"],
        ["Map", "/en/map"],
        ["Plant", "/en/plant"],
        ["Gallery", "/en/gallery"],
        ["Account", "/en/login"],
      ],
    ],
  ] as const)("en %s, propose cinq entrées avec un libellé court", (locale, expected) => {
    const links = within(renderAt(`/${locale}`, locale)).getAllByRole("link");

    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual(expected);
  });

  it("donne à chaque entrée un pictogramme, caché aux lecteurs d'écran", () => {
    for (const link of within(renderAt("/fr")).getAllByRole("link")) {
      const icon = link.querySelector("svg");
      expect(icon, link.textContent ?? "").not.toBeNull();
      expect(icon?.closest("[aria-hidden]")).not.toBeNull();
    }
  });

  it("donne à chaque entrée une zone tactile d'au moins 48 px", () => {
    for (const link of within(renderAt("/fr")).getAllByRole("link")) {
      expect(link).toHaveClass("min-h-16", "min-w-12");
    }
  });

  it.each([
    ["/fr", "Accueil"],
    ["/fr/carte", "Carte"],
    ["/fr/planter", "Planter"],
    ["/fr/galerie", "Galerie"],
    ["/fr/connexion", "Compte"],
  ])("sur %s, seule l'entrée « %s » est active", (pathname, label) => {
    expect(current(renderAt(pathname))).toEqual([label]);
  });

  it("reconnaît la page active à travers les URL traduites", () => {
    expect(current(renderAt("/en/map", "en"))).toEqual(["Map"]);
  });

  it("sur une page absente de la barre, aucune entrée n'est active", () => {
    expect(current(renderAt("/fr/contact"))).toEqual([]);
  });

  it("signale l'entrée active par une forme, pas seulement par la couleur", () => {
    const nav = renderAt("/fr/carte");

    const active = within(nav).getByRole("link", { name: "Carte" });
    expect(active.querySelector("[data-active-indicator]")).not.toBeNull();
    expect(active.querySelector(".bg-primary-soft")).not.toBeNull();

    const inactive = within(nav).getByRole("link", { name: "Galerie" });
    expect(inactive.querySelector("[data-active-indicator]")).toBeNull();
    expect(inactive.querySelector(".bg-primary-soft")).toBeNull();
  });

  it("met en valeur « Planter » : un bouton plein, plus grand, au centre", () => {
    const links = within(renderAt("/fr")).getAllByRole("link");

    const featured = links[2]?.querySelector("span[aria-hidden]");
    expect(links[2]).toHaveTextContent("Planter");
    expect(featured).toHaveClass("size-14", "bg-primary", "ring-surface");
  });

  it("signale « Planter » actif par un anneau de couleur", () => {
    const link = within(renderAt("/fr/planter")).getByRole("link", { name: "Planter" });

    expect(link.querySelector("span[aria-hidden]")).toHaveClass("ring-primary-soft");
    expect(link.querySelector("[data-active-indicator]")).toBeNull();
  });

  it("est fixée en bas, réservée au téléphone, et tient compte de la zone sûre", () => {
    expect(renderAt("/fr")).toHaveClass("fixed", "bottom-0", "md:hidden", "safe-bottom");
  });
});
