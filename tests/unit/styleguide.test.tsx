import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import StyleguidePage, { metadata } from "@/app/[locale]/styleguide/page";
import { isStyleguideEnabled } from "@/lib/utils/styleguide";

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

describe("isStyleguideEnabled", () => {
  it.each([
    [{ NODE_ENV: "development" }, true],
    [{ NODE_ENV: "test" }, true],
    [{ NODE_ENV: "production" }, false],
    [{ NODE_ENV: "production", STYLEGUIDE_ENABLED: "" }, false],
    [{ NODE_ENV: "production", STYLEGUIDE_ENABLED: "0" }, false],
    [{ NODE_ENV: "production", STYLEGUIDE_ENABLED: "true" }, false],
    [{ NODE_ENV: "production", STYLEGUIDE_ENABLED: "1" }, true],
  ])("%j donne %s", (env, expected) => {
    expect(isStyleguideEnabled(env)).toBe(expected);
  });
});

describe("page /styleguide", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("est exclue de l'indexation", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it("appelle notFound() en production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("STYLEGUIDE_ENABLED", "");
    expect(() => StyleguidePage()).toThrow("NEXT_NOT_FOUND");
  });

  it("présente les fondations et les composants hors production", () => {
    render(<StyleguidePage />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Design system PlanteleMonde");
    for (const title of [
      "Couleurs",
      "Typographie",
      "Rayons et ombres",
      "Boutons",
      "Pictogrammes et lecture vocale",
      "Formulaires",
      "Étiquettes de statut",
      "Alertes",
      "Modale et message flottant",
      "Attente",
      "Images et avatars",
      "Étapes",
      "État vide",
    ]) {
      expect(screen.getByRole("heading", { level: 2, name: title })).toBeInTheDocument();
    }
  });
});
