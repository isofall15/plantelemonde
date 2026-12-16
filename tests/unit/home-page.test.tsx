import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import HomePage from "@/app/[locale]/page";
import { SITE_NAME } from "@/constants/site";

it("la page d'accueil provisoire affiche le nom de la plateforme", () => {
  render(<HomePage />);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(SITE_NAME);
});
