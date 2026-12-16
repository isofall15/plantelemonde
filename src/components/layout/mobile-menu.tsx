"use client";

import { useId, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";

type MobileMenuProps = {
  openLabel: string;
  closeLabel: string;
  title: string;
  /** Pictogrammes rendus par le serveur : ils n'alourdissent pas le JavaScript de la page. */
  openIcon: ReactNode;
  closeIcon: ReactNode;
  className?: string;
  /** Contenu du panneau, rendu par le serveur. */
  children: ReactNode;
};

const focusable =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Une entrée masquée (display: none) ne peut pas recevoir le focus : elle ne borne pas le piège.
const isShown = (element: HTMLElement) => element.checkVisibility?.() ?? true;

const iconButton = cn(buttonVariants({ variant: "ghost" }), "px-2");

/**
 * Menu hamburger, sur l'élément natif <dialog> : le navigateur fournit la couche supérieure
 * et rend le reste de la page inerte. Le verrouillage du défilement est en CSS (globals.css).
 */
export function MobileMenu({
  openLabel,
  closeLabel,
  title,
  openIcon,
  closeIcon,
  className,
  children,
}: MobileMenuProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const id = useId();

  const show = () => {
    dialog.current?.showModal();
    setOpen(true);
  };
  const close = () => dialog.current?.close();

  const handleKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== "Tab") return;

    // Sans ceci, Tab sortirait du panneau vers la barre du navigateur : on boucle.
    const panel = event.currentTarget;
    const items = [...panel.querySelectorAll<HTMLElement>(focusable)].filter(isShown);
    const first = items[0];
    const last = items.at(-1);
    if (!first || !last) return;

    const outside = !items.some((item) => item === document.activeElement);
    if (event.shiftKey && (outside || document.activeElement === first)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (outside || document.activeElement === last)) {
      event.preventDefault();
      first.focus();
    }
  };

  const handleClick = (event: MouseEvent<HTMLDialogElement>) => {
    // Un clic sur le voile ferme le menu. Un lien suivi aussi : la navigation se fait
    // sans recharger la page, le panneau resterait ouvert par-dessus la suivante.
    const target = event.target as Element;
    if (target === event.currentTarget || target.closest("a")) close();
  };

  const handleClose = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  return (
    <div className={className}>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={id}
        onClick={show}
        className={iconButton}
      >
        {openIcon}
        <span className="sr-only">{openLabel}</span>
      </button>
      <dialog
        ref={dialog}
        id={id}
        aria-label={title}
        data-scroll-lock
        onClose={handleClose}
        onKeyDown={handleKeyDown}
        onClick={handleClick}
        className="safe-top safe-bottom m-0 ms-auto h-dvh max-h-dvh w-80 max-w-full overflow-y-auto overscroll-contain bg-surface text-dark shadow-modal backdrop:bg-dark/40"
      >
        {/* Ce bloc couvre tout le panneau : seul un clic sur le voile atteint le <dialog>. */}
        <div className="flex min-h-full flex-col gap-4 p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-h3">{title}</p>
            <button type="button" onClick={close} className={iconButton}>
              {closeIcon}
              <span className="sr-only">{closeLabel}</span>
            </button>
          </div>
          {children}
        </div>
      </dialog>
    </div>
  );
}
