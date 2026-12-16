"use client";

import { X } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils/cn";

import { feedbackIcons, type FeedbackVariant } from "./feedback-icons";

type ToastProps = {
  open: boolean;
  onClose: () => void;
  variant: FeedbackVariant;
  /** Nom accessible du bouton de fermeture. */
  closeLabel: string;
  children: ReactNode;
};

// Le message reste affiché jusqu'à sa fermeture : une personne qui lit lentement
// ne doit pas le voir disparaître.
export function Toast({ open, onClose, variant, closeLabel, children }: ToastProps) {
  const { icon: Icon, color } = feedbackIcons[variant];

  return (
    // La région existe avant le message, sans quoi les lecteurs d'écran ne l'annoncent pas.
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex justify-center"
    >
      {open && (
        <div className="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-lg border border-border bg-surface p-2 ps-4 text-dark shadow-modal">
          <Icon aria-hidden className={cn("size-6 shrink-0", color)} />
          <div className="min-w-0 flex-1 text-body">{children}</div>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-primary-soft active:bg-primary-soft"
          >
            <X aria-hidden className="size-6" />
          </button>
        </div>
      )}
    </div>
  );
}
