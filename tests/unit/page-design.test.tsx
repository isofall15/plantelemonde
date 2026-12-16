import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ProvisionalPage } from "@/components/layout/provisional-page";
import { Wordmark } from "@/components/layout/wordmark";
import { SITE_NAME, SITE_NAME_PARTS } from "@/constants/site";

// Le sélecteur dépend du routeur : il a ses propres tests.
vi.mock("@/components/layout/language-switcher", () => ({
  LanguageSwitcher: ({ label }: { label: string }) => <nav aria-label={label} />,
}));

describe("Wordmark", () => {
  it("écrit le nom en un seul mot", () => {
    render(
      <h1>
        <Wordmark />
      </h1>,
    );

    expect(screen.getByRole("heading").textContent).toBe(SITE_NAME);
  });

  it("colore « le » comme sur le logo, et lui seul", () => {
    const { container } = render(<Wordmark />);

    const colored = container.querySelectorAll(".text-primary");
    expect([...colored].map((element) => element.textContent)).toEqual(["le"]);
  });

  it("découpe exactement le nom de la plateforme", () => {
    expect(SITE_NAME_PARTS.join("")).toBe(SITE_NAME);
  });
});

describe("ProvisionalPage", () => {
  const renderPage = (note?: string) =>
    render(<ProvisionalPage title="Titre" lead="Accroche" note={note} languageSwitcherLabel="Langue" />);

  it("affiche le titre, l'accroche puis la phrase secondaire, dans le contenu principal", () => {
    renderPage("Signature");

    expect(screen.getByRole("main").textContent).toBe("TitreAccrocheSignature");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Titre");
  });

  it("sans phrase secondaire, ne laisse ni filet ni paragraphe vide", () => {
    renderPage();

    const main = screen.getByRole("main");
    expect(main.querySelectorAll("p")).toHaveLength(1);
    expect(main.querySelector(".bg-accent")).toBeNull();
  });

  it("place le sélecteur de langue dans l'en-tête, hors du contenu principal", () => {
    renderPage();

    const nav = screen.getByRole("navigation", { name: "Langue" });
    expect(screen.getByRole("banner")).toContainElement(nav);
    expect(screen.getByRole("main")).not.toContainElement(nav);
  });

  it("montre l'emblème en image décorative : le nom est déjà écrit en texte", () => {
    renderPage();

    const emblem = screen.getByRole("main").querySelector("img");
    expect(emblem).toHaveAttribute("alt", "");
    expect(emblem).toHaveAttribute("src", "/logos/globe-160.webp");
    expect(emblem).toHaveAttribute("srcset", "/logos/globe-160.webp 160w, /logos/globe-240.webp 240w");
    // Dimensions déclarées : la place est réservée, rien ne saute au chargement.
    expect(emblem).toHaveAttribute("width", "160");
    expect(emblem).toHaveAttribute("height", "251");
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("cache le paysage aux lecteurs d'écran et le laisse hors du contenu principal", () => {
    const { container } = renderPage();

    const scenery = container.querySelector(".scenery");
    expect(scenery).toHaveAttribute("aria-hidden", "true");
    expect(scenery).toBeEmptyDOMElement();
    expect(screen.getByRole("main")).not.toContainElement(scenery as HTMLElement);
  });
});
