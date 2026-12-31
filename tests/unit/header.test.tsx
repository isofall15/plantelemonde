import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Header } from "@/components/layout/header";
import { MainNav } from "@/components/layout/main-nav";
import { features } from "@/constants/features";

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

function renderHeader(locale: "fr" | "en") {
  url.pathname = `/${locale}`;
  const { container } = renderWithIntl(<Header />, locale);
  const header = container.querySelector("header");
  if (!header) throw new Error("L'en-tête n'a pas été rendu.");
  return header;
}

/** Classes qui retirent un élément de l'écran, à toutes les tailles ou à certaines. */
function hidingClasses(element: Element, root: Element) {
  const found: string[] = [];
  for (let node: Element | null = element; node && node !== root.parentElement; node = node.parentElement) {
    found.push(...[...node.classList].filter((name) => /(?:^|:)(?:hidden|invisible|sr-only|opacity-0)$/.test(name)));
  }
  return found;
}

describe.each([
  ["fr", "/fr/sponsoring", "/fr/connexion", "/fr/inscription"],
  ["en", "/en/sponsor", "/en/login", "/en/signup"],
] as const)("Header en %s", (locale, donateHref, loginHref, signupHref) => {
  const t = messages[locale];

  it("porte le bouton de don, qui mène à la page de don", () => {
    const header = renderHeader(locale);

    expect(within(header).getByRole("link", { name: t.nav.donate })).toHaveAttribute("href", donateHref);
  });

  it("ne cache le bouton de don à aucune taille d'écran", () => {
    const header = renderHeader(locale);

    const donate = within(header).getByRole("link", { name: t.nav.donate });
    expect(hidingClasses(donate, header)).toEqual([]);
  });

  it("ne range pas le bouton de don dans le menu hamburger", () => {
    const header = renderHeader(locale);

    const dialog = header.querySelector("dialog");
    expect(dialog).not.toBeNull();
    expect(dialog?.querySelector(`a[href="${donateHref}"]`)).toBeNull();
  });

  it("lui donne la variante accent : fond doré, texte foncé", () => {
    const header = renderHeader(locale);

    const donate = within(header).getByRole("link", { name: t.nav.donate });
    expect(donate).toHaveClass("bg-accent", "text-dark");
  });

  it("donne accès à la connexion et à l'inscription", () => {
    const header = renderHeader(locale);

    expect(within(header).getByRole("link", { name: t.nav.login })).toHaveAttribute("href", loginHref);
    expect(within(header).getByRole("link", { name: t.nav.signup })).toHaveAttribute("href", signupHref);
  });

  it("porte le sélecteur de langue sur grand écran", () => {
    const header = renderHeader(locale);

    const switcher = within(header).getByRole("navigation", { name: t.a11y.languageSwitcher });
    expect(switcher.closest("dialog")).toBeNull();
    expect(switcher.parentElement).toHaveClass("max-lg:hidden");
  });

  it("range aussi le sélecteur de langue dans le menu hamburger", () => {
    const header = renderHeader(locale);

    const dialog = header.querySelector("dialog");
    expect(dialog?.querySelector(`nav[aria-label="${t.a11y.languageSwitcher}"]`)).not.toBeNull();
  });

  it("place le logo en premier, avec le nom de la plateforme pour les lecteurs d'écran", () => {
    const header = renderHeader(locale);

    const logo = header.querySelector("a");
    expect(logo).toHaveAttribute("href", `/${locale}`);
    expect(logo).toHaveTextContent("PlanteleMonde");
    expect(logo?.querySelector("img")).toHaveAttribute("src", "/logos/globe-96.webp");
  });
});

describe("Header", () => {
  it("reste en haut de l'écran pendant le défilement", () => {
    expect(renderHeader("fr")).toHaveClass("sticky", "top-0");
  });

  it("ne montre le bouton du menu hamburger que sous le palier de bureau", () => {
    const header = renderHeader("fr");

    const trigger = within(header).getByRole("button", { name: messages.fr.a11y.openMenu });
    expect(trigger.parentElement).toHaveClass("lg:hidden");
  });
});

describe("MainNav", () => {
  it.each([
    [
      "fr",
      [
        ["Planter un arbre", "/fr/planter"],
        ["Carte", "/fr/carte"],
        ["Galerie", "/fr/galerie"],
        ["Statistiques", "/fr/statistiques"],
        ["À propos", "/fr/a-propos"],
        ["Partenaires", "/fr/partenaires"],
        ["Contact", "/fr/contact"],
        ["Marketplace", "/fr/marketplace"],
      ],
    ],
    [
      "en",
      [
        ["Plant a tree", "/en/plant"],
        ["Map", "/en/map"],
        ["Gallery", "/en/gallery"],
        ["Statistics", "/en/statistics"],
        ["About", "/en/about"],
        ["Partners", "/en/partners"],
        ["Contact", "/en/contact"],
        ["Marketplace", "/en/marketplace"],
      ],
    ],
  ] as const)("en %s, propose les entrées du site, dans l'ordre", (locale, expected) => {
    renderWithIntl(<MainNav />, locale);

    const nav = screen.getByRole("navigation", { name: messages[locale].a11y.mainNavigation });
    const links = within(nav).getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual(expected);
  });

  it("masque la Marketplace quand sa fonctionnalité est éteinte", () => {
    const flags = features as { marketplace: boolean };
    flags.marketplace = false;
    try {
      renderWithIntl(<MainNav />);
      expect(screen.queryByRole("link", { name: messages.fr.nav.marketplace })).toBeNull();
    } finally {
      flags.marketplace = true;
    }
  });
});
