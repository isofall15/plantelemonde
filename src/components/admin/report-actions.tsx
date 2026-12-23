"use client";

import { Check, EyeOff, ShieldAlert, Trash2, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import type { ReportAction, ReportTarget } from "@/constants/social";
import { useRouter } from "@/i18n/navigation";
import { REMOVAL_REASON_MAX_LENGTH } from "@/lib/validations/social";
import { resolveReportAction } from "@/services/admin/actions";

import { ConfirmDialog, thrownCodeOf } from "./confirm-dialog";

const looks: Record<ReportAction, { label: "hide" | "remove" | "warn" | "dismiss"; icon: LucideIcon }> = {
  hidden: { label: "hide", icon: EyeOff },
  removed: { label: "remove", icon: Trash2 },
  warned: { label: "warn", icon: ShieldAlert },
  dismissed: { label: "dismiss", icon: Check },
};

type ReportActionsProps = {
  targetType: ReportTarget;
  targetId: string;
  /** Les décisions qui ont un sens pour ce contenu. */
  actions: readonly ReportAction[];
};

/** Les décisions sur un contenu signalé, chacune confirmée. */
export function ReportActions({ targetType, targetId, actions }: ReportActionsProps) {
  const t = useTranslations("admin.reports");
  const router = useRouter();
  const [open, setOpen] = useState<ReportAction | null>(null);
  // Supprimer un arbre demande un motif et une case cochée : ses photos ne reviennent pas.
  const removingTree = open === "removed" && targetType === "plantation";

  async function decide(action: ReportAction, reason: string): Promise<string | null> {
    try {
      const result = await resolveReportAction({
        target_type: targetType,
        target_id: targetId,
        action,
        ...(reason ? { reason } : {}),
      });
      if (!result.ok) return result.error.code;
    } catch (error) {
      return thrownCodeOf(error);
    }
    setOpen(null);
    router.refresh();
    return null;
  }

  return (
    <div className="flex flex-wrap gap-2">
      {actions.map((action) => {
        const { label, icon } = looks[action];
        return (
          <Button
            key={action}
            variant={action === "removed" ? "destructive" : "secondary"}
            icon={icon}
            className="px-4"
            onClick={() => setOpen(action)}
            data-decision={action}
          >
            {t(label)}
          </Button>
        );
      })}

      {open && (
        <ConfirmDialog
          title={t(looks[open].label)}
          description={t(`${looks[open].label}Help`)}
          submitLabel={t(looks[open].label)}
          icon={looks[open].icon}
          destructive={open === "removed"}
          {...(removingTree
            ? {
                field: { label: t("reason"), maxLength: REMOVAL_REASON_MAX_LENGTH, required: true },
                confirmation: t("confirmRemove"),
              }
            : {})}
          onSubmit={(reason) => decide(open, reason)}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
