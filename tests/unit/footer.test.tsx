import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Footer } from "@/components/layout/footer";
import { CONTACT, SOCIAL_LINKS, type SocialLink } from "@/constants/site";

import { messages, renderWithIntl } from "./helpers/render-with-intl";

vi.mock("next/navigation", () => ({
  usePathname: () => "/fr",
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({}),
  redirect: () => {},
  permanentRedirect: () => {},
}));

function renderFooter(locale: "fr" | "en" = "fr", socialLinks?: readonly SocialLink[]) {
  renderWithIntl(<Footer socialLinks={socialLinks} />, locale);
  return screen.getByRole("contentinfo");
}

describe.each([
  ["fr", "Diannah, Kafountine, Ziguinchor, Sénégal", "/fr/mentions-legales", "/fr/politique-de-confidentialite"],
  ["en", "Diannah, Kafountine, Ziguinchor, Senegal", "/en/legal-notice", "/en/privacy-policy"],
] as const)("Footer en %s", (locale, address, legalHref, privacyHref) => {
  const t = messages[locale];

  it("donne l'adresse, avec le pays dans la langue de la page", () => {
    expect(renderFooter(locale)).toHaveTextContent(address);
  });

  it("affiche la signature", () => {
    expect(within(renderFooter(locale)).getByText(t.home.signature)).toBeInTheDocument();
  });

  it("mène aux mentions légales et à la politique de confidentialité", () => {
    const nav = within(renderFooter(locale)).getByRole("navigation", { name: t.a11y.legalNavigation });

    expect(within(nav).getByRole("link", { name: t.nav.legalNotice })).toHaveAttribute("href", legalHref);
    expect(within(nav).getByRole("link", { name: t.nav.privacy })).toHaveAttribute("href", privacyHref);
  });

  it("propose la navigation secondaire, don compris", () => {
    const nav = within(renderFooter(locale)).getByRole("navigation", { name: t.a11y.footerNavigation });

    expect(within(nav).getAllByRole("link").map((link) => link.textContent)).toEqual([
      t.nav.plant,
      t.nav.map,
      t.nav.gallery,
      t.nav.statistics,
      t.nav.about,
      t.nav.partners,
      t.nav.contact,
      t.nav.marketplace,
      t.nav.donate,
    ]);
  });
});

describe("Footer", () => {
  it("rend le téléphone appelable, sans espaces dans le lien", () => {
    const link = within(renderFooter()).getByRole("link", { name: CONTACT.phone });

    expect(link).toHaveAttribute("href", "tel:+221771331482");
  });

  it("écrit le numéro de gauche à droite, même dans une page en arabe", () => {
    renderFooter();

    expect(screen.getByText(CONTACT.phone)).toHaveAttribute("dir", "ltr");
  });

  it("rend l'adresse de courriel cliquable", () => {
    const link = within(renderFooter()).getByRole("link", { name: CONTACT.email });

    expect(link).toHaveAttribute("href", `mailto:${CONTACT.email}`);
  });

  it("ne montre aucun réseau social tant qu'aucune adresse n'a été fournie", () => {
    const footer = renderFooter();

    expect(SOCIAL_LINKS).toEqual([]);
    expect(within(footer).queryByText(messages.fr.footer.social)).toBeNull();
  });

  it("montre les réseaux sociaux dès qu'ils sont déclarés, dans un nouvel onglet", () => {
    const footer = renderFooter("fr", [{ name: "Exemple", url: "https://example.org/plantelemonde" }]);

    expect(within(footer).getByRole("heading", { name: messages.fr.footer.social })).toBeInTheDocument();
    const link = within(footer).getByRole("link", { name: "Exemple" });
    expect(link).toHaveAttribute("href", "https://example.org/plantelemonde");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("ne contient pas de titre de premier niveau : il appartient à la page", () => {
    renderFooter();

    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
  });

  it("porte un sélecteur de langue pour les écrans sans place dans l'en-tête", () => {
    const switcher = within(renderFooter()).getByRole("navigation", { name: messages.fr.a11y.languageSwitcher });

    expect(switcher.parentElement).toHaveClass("lg:hidden");
  });

  it("réserve la place de la barre de navigation du téléphone", () => {
    expect(renderFooter()).toHaveClass("clear-bottom-nav");
  });
});
