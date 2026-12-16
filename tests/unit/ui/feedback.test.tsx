import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CircleCheck, Sprout } from "lucide-react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { IconLabel } from "@/components/ui/icon-label";
import { Modal } from "@/components/ui/modal";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { StepIndicator } from "@/components/ui/step-indicator";
import { Toast } from "@/components/ui/toast";

describe("Badge", () => {
  it.each(["info", "success", "warning", "error"] as const)(
    "la variante %s porte une icône et un texte",
    (variant) => {
      const { container } = render(
        <Badge variant={variant} icon={CircleCheck}>
          Approuvée
        </Badge>,
      );
      expect(screen.getByText("Approuvée")).toBeInTheDocument();
      expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    },
  );
});

describe("Alert", () => {
  it("une erreur a le rôle alert", () => {
    render(<Alert variant="error" title="Envoi impossible" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Envoi impossible");
  });

  it.each(["info", "success", "warning"] as const)("la variante %s a le rôle status", (variant) => {
    render(
      <Alert variant={variant} title="Information">
        Détail du message
      </Alert>,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Détail du message");
  });

  it.each(["info", "success", "warning", "error"] as const)(
    "la variante %s porte une icône",
    (variant) => {
      const { container } = render(<Alert variant={variant} title="Titre" />);
      expect(container.querySelector("svg")).not.toBeNull();
    },
  );
});

describe("Toast", () => {
  it("garde sa région d'annonce même fermé", () => {
    render(
      <Toast open={false} onClose={vi.fn()} variant="success" closeLabel="Fermer">
        Arbre enregistré
      </Toast>,
    );
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
    expect(screen.queryByText("Arbre enregistré")).not.toBeInTheDocument();
  });

  it("affiche son message dans la région une fois ouvert", () => {
    render(
      <Toast open onClose={vi.fn()} variant="success" closeLabel="Fermer">
        Arbre enregistré
      </Toast>,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Arbre enregistré");
  });

  it("se ferme au clavier", async () => {
    const onClose = vi.fn();
    render(
      <Toast open onClose={onClose} variant="info" closeLabel="Fermer">
        Message
      </Toast>,
    );

    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Fermer" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe("Modal", () => {
  function Example({ description }: { description?: string }) {
    return (
      <Modal
        title="Confirmer"
        description={description}
        closeLabel="Fermer"
        trigger={<Button>Ouvrir</Button>}
      >
        <Button>Valider</Button>
      </Modal>
    );
  }

  it("est fermée au départ", () => {
    render(<Example />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("s'ouvre au clavier avec un nom accessible", async () => {
    render(<Example />);
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("dialog", { name: "Confirmer" })).toBeInTheDocument();
  });

  it("relie sa description", async () => {
    render(<Example description="Cette action est définitive." />);
    await userEvent.click(screen.getByRole("button", { name: "Ouvrir" }));
    expect(screen.getByRole("dialog")).toHaveAccessibleDescription("Cette action est définitive.");
  });

  it("piège le focus à l'intérieur", async () => {
    render(<Example />);
    await userEvent.click(screen.getByRole("button", { name: "Ouvrir" }));
    const dialog = screen.getByRole("dialog");

    for (let i = 0; i < 4; i += 1) {
      await userEvent.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
  });

  it("se ferme avec Échap et rend le focus au déclencheur", async () => {
    render(<Example />);
    const trigger = screen.getByRole("button", { name: "Ouvrir" });
    await userEvent.click(trigger);
    await userEvent.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await vi.waitFor(() => expect(trigger).toHaveFocus());
  });

  it("se ferme avec le bouton de fermeture", async () => {
    render(<Example />);
    await userEvent.click(screen.getByRole("button", { name: "Ouvrir" }));
    await userEvent.click(screen.getByRole("button", { name: "Fermer" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("peut être contrôlée, sans déclencheur ni contenu", async () => {
    function Controlled() {
      const [open, setOpen] = useState(true);
      return <Modal title="Info" closeLabel="Fermer" open={open} onOpenChange={setOpen} />;
    }

    render(<Controlled />);
    await userEvent.click(screen.getByRole("button", { name: "Fermer" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("Spinner", () => {
  it("annonce son libellé", () => {
    render(<Spinner label="Chargement en cours" />);
    expect(screen.getByRole("status")).toHaveTextContent("Chargement en cours");
  });
});

describe("Skeleton", () => {
  it("est masqué aux lecteurs d'écran", () => {
    const { container } = render(<Skeleton className="h-6" />);
    expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
    expect(container.firstChild).toHaveClass("h-6");
  });
});

describe("Card", () => {
  it("rend son contenu avec le rayon et l'ombre des cartes", () => {
    render(<Card>Contenu</Card>);
    expect(screen.getByText("Contenu")).toHaveClass("rounded-lg", "shadow-card", "bg-surface");
  });
});

describe("StepIndicator", () => {
  const steps = [
    { label: "Photo", icon: Sprout },
    { label: "Lieu", icon: Sprout },
    { label: "Envoi", icon: Sprout },
  ];

  function renderAt(current: number) {
    render(<StepIndicator steps={steps} current={current} label="Étapes" completedLabel="terminée" />);
    return screen.getAllByRole("listitem");
  }

  it("est une liste nommée", () => {
    renderAt(0);
    expect(screen.getByRole("list", { name: "Étapes" })).toBeInTheDocument();
  });

  it("marque l'étape en cours, et elle seule", () => {
    const items = renderAt(1);
    expect(items[0]).not.toHaveAttribute("aria-current");
    expect(items[1]).toHaveAttribute("aria-current", "step");
    expect(items[2]).not.toHaveAttribute("aria-current");
  });

  it("en version compacte, garde les libellés pour les lecteurs d'écran sur téléphone", () => {
    render(<StepIndicator compact steps={steps} current={0} label="Étapes" completedLabel="terminée" />);
    for (const { label } of steps) expect(screen.getByText(label)).toHaveClass("max-md:sr-only");
  });

  it("sans le demander, les libellés restent visibles", () => {
    renderAt(0);
    expect(screen.getByText("Lieu")).not.toHaveClass("max-md:sr-only");
  });

  it("signale une étape terminée par une coche et un texte", () => {
    const [done, current, upcoming] = renderAt(1);
    expect(done).toHaveTextContent("Photo (terminée)");
    expect(done?.querySelector("svg.lucide-check")).not.toBeNull();
    expect(current?.querySelector("svg.lucide-sprout")).not.toBeNull();
    expect(upcoming).not.toHaveTextContent("terminée");
  });
});

describe("EmptyState", () => {
  it("affiche un titre seul", () => {
    render(<EmptyState icon={Sprout} title="Aucun arbre" />);
    expect(screen.getByRole("heading", { level: 3, name: "Aucun arbre" })).toBeInTheDocument();
  });

  it("affiche la description et l'action", () => {
    render(
      <EmptyState
        icon={Sprout}
        title="Aucun arbre"
        description="Plantez le premier."
        action={<Button>Planter</Button>}
      />,
    );
    expect(screen.getByText("Plantez le premier.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Planter" })).toBeInTheDocument();
  });
});

describe("IconLabel", () => {
  it.each([
    [undefined, "32"],
    [40, "40"],
    [48, "48"],
  ] as const)("taille %s : pictogramme de %s px", (size, expected) => {
    const { container } = render(<IconLabel icon={Sprout} label="Planter" size={size} />);
    expect(container.querySelector("svg")).toHaveAttribute("width", expected);
    expect(container.querySelector("svg")).toHaveAttribute("height", expected);
  });

  it("donne son nom au bouton qui le contient", () => {
    render(
      <button type="button">
        <IconLabel icon={Sprout} label="Planter" />
      </button>,
    );
    expect(screen.getByRole("button")).toHaveAccessibleName("Planter");
  });
});
