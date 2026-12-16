import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { MobileMenu } from "@/components/layout/mobile-menu";

// jsdom ne sait pas ouvrir un <dialog> en modale : on reproduit l'essentiel de l'élément natif.
const prototype = HTMLDialogElement.prototype;
const native = { showModal: prototype.showModal, close: prototype.close };

beforeEach(() => {
  prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.open = true;
  };
  prototype.close = function close(this: HTMLDialogElement) {
    if (!this.open) return;
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
});

afterEach(() => {
  Object.assign(prototype, native);
});

const links = (
  <nav>
    <a href="#statistiques">Statistiques</a>
    <p>Texte du panneau</p>
    <a href="#contact">Contact</a>
  </nav>
);

function renderMenu(children: ReactNode = links) {
  render(
    <MobileMenu
      title="Menu"
      openLabel="Ouvrir le menu"
      closeLabel="Fermer le menu"
      openIcon={<svg aria-hidden />}
      closeIcon={<svg aria-hidden />}
    >
      {children}
    </MobileMenu>,
  );
  return {
    trigger: screen.getByRole("button", { name: "Ouvrir le menu" }),
    dialog: document.querySelector("dialog")!,
  };
}

function openMenu(children: ReactNode = links) {
  const menu = renderMenu(children);
  fireEvent.click(menu.trigger);
  return menu;
}

describe("MobileMenu", () => {
  describe("ouverture", () => {
    it("est fermé au départ", () => {
      const { trigger, dialog } = renderMenu();

      expect(dialog.open).toBe(false);
      expect(trigger).toHaveAttribute("aria-expanded", "false");
    });

    it("s'ouvre en modale au clic sur le bouton", () => {
      const { trigger, dialog } = openMenu();

      expect(dialog.open).toBe(true);
      expect(trigger).toHaveAttribute("aria-expanded", "true");
    });

    it("relie le bouton au panneau qu'il commande", () => {
      const { trigger, dialog } = renderMenu();

      expect(dialog.id).not.toBe("");
      expect(trigger).toHaveAttribute("aria-controls", dialog.id);
      expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
    });

    it("nomme le panneau", () => {
      openMenu();

      expect(screen.getByRole("dialog", { name: "Menu" })).toBeInTheDocument();
    });

    it("demande le verrouillage du défilement de la page", () => {
      expect(openMenu().dialog).toHaveAttribute("data-scroll-lock");
    });
  });

  describe("fermeture", () => {
    it("se ferme à la touche Échap", () => {
      const { trigger, dialog } = openMenu();

      fireEvent.keyDown(screen.getByText("Contact"), { key: "Escape" });

      expect(dialog.open).toBe(false);
      expect(trigger).toHaveAttribute("aria-expanded", "false");
    });

    it("rend le focus au bouton qui l'a ouvert", () => {
      const { trigger } = openMenu();
      screen.getByText("Contact").focus();

      fireEvent.keyDown(screen.getByText("Contact"), { key: "Escape" });

      expect(trigger).toHaveFocus();
    });

    it("se ferme au clic sur son bouton de fermeture", () => {
      const { dialog } = openMenu();

      fireEvent.click(screen.getByRole("button", { name: "Fermer le menu" }));

      expect(dialog.open).toBe(false);
    });

    it("se ferme au clic sur le voile", () => {
      const { dialog } = openMenu();

      fireEvent.click(dialog);

      expect(dialog.open).toBe(false);
    });

    it("se ferme quand on suit un lien", () => {
      const { dialog } = openMenu();

      fireEvent.click(screen.getByText("Statistiques"));

      expect(dialog.open).toBe(false);
    });

    it("reste ouvert au clic sur le reste du panneau", () => {
      const { dialog } = openMenu();

      fireEvent.click(screen.getByText("Texte du panneau"));

      expect(dialog.open).toBe(true);
    });

    it("suit l'état du panneau quand le navigateur le ferme lui-même", () => {
      const { trigger, dialog } = openMenu();

      fireEvent(dialog, new Event("close"));

      expect(trigger).toHaveAttribute("aria-expanded", "false");
    });
  });

  describe("focus piégé", () => {
    const close = () => screen.getByRole("button", { name: "Fermer le menu" });
    const press = (shiftKey: boolean) => {
      const target = document.activeElement ?? document.body;
      const dialog = document.querySelector("dialog")!;
      return fireEvent.keyDown(dialog.contains(target) ? target : dialog, { key: "Tab", shiftKey });
    };

    it("Tab sur le dernier élément revient au premier", () => {
      openMenu();
      screen.getByText("Contact").focus();

      expect(press(false)).toBe(false);
      expect(close()).toHaveFocus();
    });

    it("Maj+Tab sur le premier élément va au dernier", () => {
      openMenu();
      close().focus();

      expect(press(true)).toBe(false);
      expect(screen.getByText("Contact")).toHaveFocus();
    });

    it("entre deux éléments, laisse le navigateur déplacer le focus", () => {
      openMenu();
      screen.getByText("Statistiques").focus();

      expect(press(false)).toBe(true);
      expect(press(true)).toBe(true);
    });

    it.each([
      [false, "premier", "Fermer le menu"],
      [true, "dernier", "Contact"],
    ])("focus hors des éléments (Maj : %s), va au %s", (shiftKey, _position, name) => {
      openMenu();
      (document.activeElement as HTMLElement | null)?.blur();

      expect(press(shiftKey)).toBe(false);
      expect(document.activeElement).toHaveTextContent(name);
    });

    it("saute les éléments masqués", () => {
      openMenu();
      const contact = screen.getByText("Contact");
      contact.checkVisibility = () => false;
      screen.getByText("Statistiques").focus();

      expect(press(false)).toBe(false);
      expect(close()).toHaveFocus();
    });

    it("ne fait rien si aucun élément ne peut recevoir le focus", () => {
      const { dialog } = openMenu(null);
      close().checkVisibility = () => false;

      expect(fireEvent.keyDown(dialog, { key: "Tab" })).toBe(true);
    });

    it("ne s'occupe pas des autres touches", () => {
      const { dialog } = openMenu();

      expect(fireEvent.keyDown(dialog, { key: "a" })).toBe(true);
      expect(dialog.open).toBe(true);
    });
  });
});
