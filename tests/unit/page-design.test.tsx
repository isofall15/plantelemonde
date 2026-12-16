import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ProvisionalPage } from "@/components/layout/provisional-page";
import { Wordmark } from "@/components/layout/wordmark";
import { SITE_NAME, SITE_NAME_PARTS } from "@/constants/site";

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
  const renderPage = (props: Partial<Parameters<typeof ProvisionalPage>[0]> = {}) =>
    render(<ProvisionalPage title="Titre" lead="Accroche" {...props} />);

  it("affiche le titre, l'accroche puis la phrase secondaire, dans le contenu principal", () => {
    renderPage({ note: "Signature" });

    expect(screen.getByRole("main").textContent).toBe("TitreAccrocheSignature");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Titre");
  });

  it("sans phrase secondaire, ne laisse ni filet ni paragraphe vide", () => {
    renderPage();

    const main = screen.getByRole("main");
    expect(main.querySelectorAll("p")).toHaveLength(1);
    expect(main.querySelector(".bg-accent")).toBeNull();
  });

  it("ne rend ni en-tête, ni pied de page, ni sélecteur de langue : ils viennent du layout", () => {
    renderPage();

    expect(screen.queryByRole("banner")).toBeNull();
    expect(screen.queryByRole("contentinfo")).toBeNull();
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("porte l'ancre du lien d'évitement sur son contenu principal", () => {
    renderPage();

    expect(screen.getByRole("main")).toHaveAttribute("id", "contenu");
    expect(screen.getByRole("main")).toHaveAttribute("tabindex", "-1");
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

  it("remplace l'emblème par l'illustration qu'on lui donne", () => {
    renderPage({ visual: <span data-testid="illustration" /> });

    expect(screen.getByRole("main")).toContainElement(screen.getByTestId("illustration"));
    expect(screen.getByRole("main").querySelector("img")).toBeNull();
  });

  it("place l'action proposée sous le texte, dans le contenu principal", () => {
    renderPage({ action: <button type="button">Agir</button> });

    expect(screen.getByRole("main")).toContainElement(screen.getByRole("button", { name: "Agir" }));
  });

  it("cache le paysage aux lecteurs d'écran et le laisse hors du contenu principal", () => {
    const { container } = renderPage();

    const scenery = container.querySelector(".scenery");
    expect(scenery).toHaveAttribute("aria-hidden", "true");
    expect(scenery).toBeEmptyDOMElement();
    expect(screen.getByRole("main")).not.toContainElement(scenery as HTMLElement);
  });

  it("n'affiche pas de paysage sur une page de travail", () => {
    const { container } = renderPage({ scenery: false });

    expect(container.querySelector(".scenery")).toBeNull();
  });
});
