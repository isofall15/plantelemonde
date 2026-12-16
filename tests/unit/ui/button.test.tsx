import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Sprout } from "lucide-react";
import { describe, expect, it, vi } from "vitest";

import { Button, buttonVariants } from "@/components/ui/button";

describe("Button", () => {
  it("est un bouton de type button par défaut", () => {
    render(<Button>Planter</Button>);
    expect(screen.getByRole("button", { name: "Planter" })).toHaveAttribute("type", "button");
  });

  it("peut soumettre un formulaire", () => {
    render(<Button type="submit">Envoyer</Button>);
    expect(screen.getByRole("button")).toHaveAttribute("type", "submit");
  });

  it.each([
    ["primary", "bg-primary"],
    ["secondary", "border-primary"],
    ["accent", "bg-accent"],
    ["ghost", "border-transparent"],
    ["destructive", "text-error-text"],
  ] as const)("applique la variante %s", (variant, expected) => {
    render(<Button variant={variant}>Action</Button>);
    expect(screen.getByRole("button")).toHaveClass(expected);
  });

  it.each([
    ["md", "min-h-12"],
    ["lg", "min-h-14"],
  ] as const)("applique la taille %s", (size, expected) => {
    render(<Button size={size}>Action</Button>);
    expect(screen.getByRole("button")).toHaveClass(expected, "min-w-12");
  });

  it("garde sa taille de texte à côté de sa couleur", () => {
    render(<Button>Planter</Button>);
    expect(screen.getByRole("button")).toHaveClass("text-button", "text-surface");
  });

  it("affiche une icône masquée aux lecteurs d'écran", () => {
    const { container } = render(<Button icon={Sprout}>Planter</Button>);
    expect(container.querySelector("svg.lucide-sprout")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("button")).toHaveAccessibleName("Planter");
  });

  it("donne son apparence à un lien sans soulignement", () => {
    expect(buttonVariants({ variant: "accent" })).toContain("no-underline");
  });

  describe("clavier", () => {
    it.each(["{Enter}", " "])("s'active avec %j", async (key) => {
      const onClick = vi.fn();
      render(<Button onClick={onClick}>Planter</Button>);

      await userEvent.tab();
      expect(screen.getByRole("button")).toHaveFocus();
      await userEvent.keyboard(key);
      expect(onClick).toHaveBeenCalledOnce();
    });
  });

  describe("état disabled", () => {
    it("est désactivé et ne déclenche rien", async () => {
      const onClick = vi.fn();
      render(
        <Button disabled onClick={onClick}>
          Planter
        </Button>,
      );

      expect(screen.getByRole("button")).toBeDisabled();
      await userEvent.click(screen.getByRole("button"));
      expect(onClick).not.toHaveBeenCalled();
    });

    it("est ignoré par la tabulation", async () => {
      render(<Button disabled>Planter</Button>);
      await userEvent.tab();
      expect(screen.getByRole("button")).not.toHaveFocus();
    });
  });

  describe("état loading", () => {
    it("annonce l'attente et bloque les clics", async () => {
      const onClick = vi.fn();
      render(
        <Button loading onClick={onClick}>
          Envoi
        </Button>,
      );

      const button = screen.getByRole("button", { name: "Envoi" });
      expect(button).toHaveAttribute("aria-busy", "true");
      expect(button).toBeDisabled();
      await userEvent.click(button);
      expect(onClick).not.toHaveBeenCalled();
    });

    it("remplace l'icône par l'indicateur de chargement", () => {
      const { container } = render(
        <Button loading icon={Sprout}>
          Envoi
        </Button>,
      );

      expect(container.querySelector("svg.lucide-sprout")).toBeNull();
      expect(container.querySelector("svg.lucide-loader-circle")).not.toBeNull();
    });

    it("reste désactivé même si disabled vaut false", () => {
      render(
        <Button loading disabled={false}>
          Envoi
        </Button>,
      );
      expect(screen.getByRole("button")).toBeDisabled();
    });

    it("ne pose pas aria-busy au repos", () => {
      render(<Button>Planter</Button>);
      expect(screen.getByRole("button")).not.toHaveAttribute("aria-busy");
    });
  });
});
