"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ReactElement, ReactNode } from "react";

type ModalProps = {
  title: ReactNode;
  description?: ReactNode;
  /** Nom accessible du bouton de fermeture. */
  closeLabel: string;
  /** Élément qui ouvre la modale, en général un `Button`. */
  trigger?: ReactElement;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children?: ReactNode;
};

// Radix gère le piège à focus, la touche Échap et le retour du focus à la fermeture.
export function Modal({
  title,
  description,
  closeLabel,
  trigger,
  open,
  onOpenChange,
  children,
}: ModalProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>}
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-dark/50" />
        <Dialog.Content
          {...(description ? {} : { "aria-describedby": undefined })}
          className="fixed inset-x-4 top-1/2 z-50 mx-auto max-h-[calc(100dvh-2rem)] max-w-lg -translate-y-1/2 overflow-y-auto rounded-xl bg-surface p-6 text-dark shadow-modal"
        >
          <div className="flex items-start justify-between gap-4">
            <Dialog.Title className="pt-2 text-h3">{title}</Dialog.Title>
            <Dialog.Close
              aria-label={closeLabel}
              className="inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-primary-soft active:bg-primary-soft"
            >
              <X aria-hidden className="size-6" />
            </Dialog.Close>
          </div>
          {description && (
            <Dialog.Description className="mt-2 text-body text-gray">{description}</Dialog.Description>
          )}
          {children && <div className="mt-6">{children}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
