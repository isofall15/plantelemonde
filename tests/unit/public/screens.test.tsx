// Les écrans du Prompt 15 : ce qu'ils montrent, remplis, vides ou sans base.
import { screen, within } from "@testing-library/react";
import type { ComponentProps, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import { AboutScreen } from "@/components/about/about-screen";
import { ContactDetails } from "@/components/contact/contact-details";
import { ContactScreen } from "@/components/contact/contact-screen";
import { HomeScreen } from "@/components/home/home-screen";
import { LegalNoticeScreen } from "@/components/legal/legal-notice-screen";
import { PrivacyScreen } from "@/components/legal/privacy-screen";
import { PartnersScreen } from "@/components/partners/partners-screen";
import { homeFixture, partnersFixture } from "@/components/ui/styleguide/public-fixture";
import { subscriptionPrice } from "@/constants/shops";
import { formatMoney } from "@/lib/payments/money";

import { messages, renderWithIntl } from "../helpers/render-with-intl";

const account = vi.hoisted(() => ({ current: null as null | { firstName: string } }));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, className, children }: Pick<ComponentProps<"a">, "className" | "children"> & { href: unknown }) => (
    <a href={typeof href === "string" ? href : `/profil/${(href as { params: { id: string } }).params.id}`} className={className}>
      {children}
    </a>
  ),
}));
vi.mock("@/components/auth/use-account", () => ({ useAccount: () => account.current }));
vi.mock("@/components/map/map-preview", () => ({ MapPreview: () => <div data-testid="apercu" /> }));
vi.mock("@/components/contact/contact-form", () => ({ ContactForm: () => <form aria-label="formulaire" /> }));
vi.mock("@/components/contact/contact-messages", () => ({ ContactMessages: ({ children }: { children: ReactNode }) => children }));

// jsdom n'observe pas la fenêtre : le compteur reste sur la valeur écrite par le serveur.
vi.stubGlobal(
  "IntersectionObserver",
  class {
    observe() {}
    disconnect() {}
  },
);

const { fr, en } = messages;
const headings = (level: number) => screen.getAllByRole("heading", { level }).map((heading) => heading.textContent);

const emptyHome = { summary: null, latest: [], planters: [], partners: [] };

describe("accueil", () => {
  it("présente ses sections dans l'ordre du cahier des charges", () => {
    const { container } = renderWithIntl(<HomeScreen {...homeFixture} />);

    expect(headings(1)).toEqual([fr.home.slogan]);
    expect(headings(2)).toEqual([
      fr.home.counter.title,
      fr.home.mission.title,
      fr.home.figures.title,
      fr.home.map.title,
      fr.home.latest.title,
      fr.home.planters.title,
      fr.home.partners.title,
      fr.home.join.title,
    ]);
    expect([...container.querySelectorAll("[data-section]")]).toHaveLength(9);
  });

  it("propose de planter, la carte, la galerie et les partenaires", () => {
    renderWithIntl(<HomeScreen {...homeFixture} />);
    const link = (name: string) => screen.getByRole("link", { name });

    expect(link(fr.home.hero.plant)).toHaveAttribute("href", "/planter");
    expect(link(fr.home.hero.map)).toHaveAttribute("href", "/carte");
    expect(link(fr.home.map.open)).toHaveAttribute("href", "/carte");
    expect(link(fr.home.latest.all)).toHaveAttribute("href", "/galerie");
    expect(link(fr.home.partners.all)).toHaveAttribute("href", "/partenaires");
  });

  it("montre le compteur, les chiffres, six arbres, les planteurs et les partenaires", () => {
    const { container } = renderWithIntl(<HomeScreen {...homeFixture} />);

    expect(container.querySelector("[data-world-counter]")).toHaveTextContent("12 480");
    expect(screen.getByText("356")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: fr.home.latest.title }).querySelectorAll("article")).toHaveLength(6);
    const planters = within(screen.getByRole("region", { name: fr.home.planters.title }));
    expect(planters.getAllByRole("link")).toHaveLength(8);
    expect(planters.getAllByRole("link")[0]).toHaveAccessibleName(/Awa Diatta.*40 arbres/);
    expect(within(screen.getByRole("region", { name: fr.home.partners.title })).getAllByRole("listitem")).toHaveLength(6);
  });

  it("vide : chaque section reste, avec ce qu'il faut faire", () => {
    renderWithIntl(<HomeScreen {...emptyHome} />);

    expect(headings(2)).toHaveLength(8);
    for (const text of [
      fr.home.counter.unavailable,
      fr.home.figures.unavailable,
      fr.home.latest.emptyTitle,
      fr.home.planters.emptyTitle,
      fr.home.partners.emptyTitle.replace(/\s+/g, " "),
    ]) {
      expect(screen.getByText(text, { normalizer: (value) => value.replace(/\s+/g, " ") })).toBeInTheDocument();
    }
    expect(screen.getByRole("link", { name: fr.home.partners.write })).toHaveAttribute("href", "/contact");
  });

  it("propose l'inscription et la connexion à un visiteur, « Planter » à un membre", () => {
    const join = () => within(screen.getByRole("region", { name: fr.home.join.title }));

    const visitor = renderWithIntl(<HomeScreen {...emptyHome} />);
    expect(join().getByRole("link", { name: fr.nav.signup })).toHaveAttribute("href", "/inscription");
    expect(join().getByRole("link", { name: fr.nav.login })).toHaveAttribute("href", "/connexion");
    visitor.unmount();

    account.current = { firstName: "Awa" };
    renderWithIntl(<HomeScreen {...emptyHome} />);
    expect(join().getByRole("link", { name: fr.home.join.plant })).toHaveAttribute("href", "/planter");
    expect(join().queryByRole("link", { name: fr.nav.signup })).toBeNull();
    account.current = null;
  });

  it("est traduit en anglais", () => {
    renderWithIntl(<HomeScreen {...homeFixture} />, "en");
    expect(headings(1)).toEqual([en.home.slogan]);
    expect(screen.getByRole("link", { name: en.home.hero.plant })).toBeInTheDocument();
  });
});

describe("partenaires", () => {
  it("les range dans les trois catégories", () => {
    renderWithIntl(<PartnersScreen partners={partnersFixture} />);

    expect(headings(2)).toEqual([
      fr.partners.categories.ngo,
      fr.partners.categories.organisation,
      fr.partners.categories.school,
      fr.partners.joinTitle,
    ]);
    const school = within(screen.getByRole("region", { name: fr.partners.categories.school }));
    expect(school.getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent)).toEqual([
      "École de Diannah",
      "Université du Sud",
    ]);
  });

  it("ouvre un site externe dans un nouvel onglet, sans lui donner la page", () => {
    renderWithIntl(<PartnersScreen partners={partnersFixture} />);
    const links = screen.getAllByRole("link", { name: new RegExp(fr.partners.visit) });

    expect(links).toHaveLength(3);
    for (const link of links) {
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
      expect(link).toHaveAccessibleName(expect.stringContaining(fr.partners.newTab));
    }
  });

  it("dit qu'une catégorie est vide", () => {
    renderWithIntl(<PartnersScreen partners={partnersFixture.filter((partner) => partner.category === "ngo")} />);
    expect(screen.getAllByText(fr.partners.emptyCategory)).toHaveLength(2);
  });

  it.each([
    ["sans partenaire", [], fr.partners.emptyTitle],
    ["sans base", null, fr.partners.unavailable],
  ])("%s, le dit", (_, partners, text) => {
    renderWithIntl(<PartnersScreen partners={partners} />);
    expect(screen.getByText(text)).toBeInTheDocument();
  });
});

describe("à propos", () => {
  it("présente le projet, les personnes et ce qui reste à raconter, sans l'inventer", () => {
    renderWithIntl(<AboutScreen partners={[]} />);

    expect(headings(1)).toEqual([fr.about.title]);
    for (const name of ["Ismaila FALL", "Ibrahima FALL"]) {
      expect(screen.getByRole("heading", { level: 3, name })).toBeInTheDocument();
    }
    for (const text of [fr.about.founderRole, fr.about.referentRole, fr.about.referentDetail, fr.about.historyPending, fr.about.teamPending]) {
      expect(screen.getByText(text)).toBeInTheDocument();
    }
    for (const link of screen.getAllByRole("link", { name: fr.about.write })) expect(link).toHaveAttribute("href", "/contact");
  });
});

describe("contact", () => {
  it("met l'appel d'abord, puis les coordonnées, les horaires à venir et le formulaire", () => {
    renderWithIntl(<ContactScreen />);

    expect(screen.getByRole("link", { name: fr.contact.call })).toHaveAttribute("href", "tel:+221771331482");
    expect(screen.getByRole("link", { name: "plantelemonde@gmail.com" })).toHaveAttribute("href", "mailto:plantelemonde@gmail.com");
    expect(screen.getByText("Diannah, Kafountine, Ziguinchor, Sénégal")).toBeInTheDocument();
    expect(screen.getByText(fr.contact.hoursPending)).toBeInTheDocument();
    expect(screen.getByRole("form", { name: "formulaire" })).toBeInTheDocument();
  });

  it("n'affiche un réseau social que s'il a une adresse", () => {
    const view = renderWithIntl(<ContactDetails />);
    expect(screen.queryByText(fr.contact.socialTitle)).toBeNull();
    view.unmount();

    renderWithIntl(<ContactDetails socialLinks={[{ name: "Facebook", url: "https://facebook.com/x" }]} />);
    expect(screen.getByRole("link", { name: "Facebook" })).toHaveAttribute("rel", "noopener noreferrer");
  });
});

describe("pages légales", () => {
  it.each([
    ["mentions légales", <LegalNoticeScreen key="a" />, fr.pages.legalNotice.title, 8],
    ["confidentialité", <PrivacyScreen key="b" />, fr.pages.privacy.title, 7],
  ])("%s : une version provisoire annoncée, une section par sujet", (_, page, title, sections) => {
    renderWithIntl(page);

    expect(headings(1)).toEqual([title]);
    expect(headings(2)).toHaveLength(sections);
    expect(screen.getByText(fr.legal.draft)).toBeInTheDocument();
  });

  it("les mentions légales disent le rôle du site dans la marketplace", () => {
    const { container } = renderWithIntl(<LegalNoticeScreen />);
    const price = formatMoney(subscriptionPrice.amountMinor, subscriptionPrice.currency, "fr");

    expect(headings(2)).toContain(fr.legal.notice.marketTitle);
    // Le texte brut, pour que les espaces insécables soient comparées telles qu'écrites.
    expect(container.textContent).toContain(fr.legal.notice.marketSales);
    expect(container.textContent).toContain(fr.marketplace.list.rules);
    // Le prix vient de la constante : le texte ne peut pas annoncer un autre montant.
    expect(container.textContent).toContain(fr.legal.notice.marketSubscription.replace("{price}", price));
  });

  it("la confidentialité dit ce que les boutiques et les produits montrent et deviennent", () => {
    const { container } = renderWithIntl(<PrivacyScreen />);

    for (const text of [
      fr.legal.privacy.collect.shops,
      fr.legal.privacy.publicShopsText,
      fr.legal.privacy.publicContactText,
      fr.legal.privacy.durationShopsText,
      fr.legal.privacy.services.saspay,
    ]) {
      expect(container.textContent).toContain(text);
    }
    expect(fr.legal.privacy.services.saspay).toContain("abonnements");
  });
});
