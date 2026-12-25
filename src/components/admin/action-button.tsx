"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { REASON_MAX_LENGTH } from "@/lib/validations/admin";
import { useRouter } from "@/i18n/navigation";
import type { ActionResult } from "@/lib/security/action-handler";

import { actionButtonIcons, type ActionIcon } from "./action-icons";
import { ConfirmDialog, thrownCodeOf } from "./confirm-dialog";

type ActionButtonProps = {
  /** Une action serveur de l'administration. */
  action: (input: unknown) => Promise<ActionResult<unknown>>;
  input: Record<string, unknown>;
  label: string;
  icon: ActionIcon;
  /** Titre de la boîte de confirmation. */
  title: string;
  description?: string | undefined;
  destructive?: boolean;
  /** Avec un libellé, un motif est demandé et envoyé dans `reason`. */
  reasonLabel?: string | undefined;
  /** Page à ouvrir ensuite, quand celle-ci n'existera plus. */
  after?: "/admin/contenus/actualites" | undefined;
};

/** Un geste de l'administration : un bouton, une confirmation, puis la page relue. */
export function ActionButton({
  action,
  input,
  label,
  icon,
  title,
  description,
  destructive = false,
  reasonLabel,
  after,
}: ActionButtonProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const Icon = actionButtonIcons[icon];

  async function submit(reason: string): Promise<string | null> {
    try {
      const result = await action(reasonLabel ? { ...input, reason } : input);
      if (!result.ok) return result.error.code;
    } catch (error) {
      return thrownCodeOf(error);
    }
    setOpen(false);
    if (after) router.replace(after);
    else router.refresh();
    return null;
  }

  return (
    <>
      <Button variant={destructive ? "destructive" : "secondary"} icon={Icon} onClick={() => setOpen(true)} className="px-4">
        {label}
      </Button>
      {open && (
        <ConfirmDialog
          title={title}
          description={description}
          submitLabel={label}
          icon={Icon}
          destructive={destructive}
          field={reasonLabel ? { label: reasonLabel, maxLength: REASON_MAX_LENGTH, required: true } : undefined}
          onSubmit={submit}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
