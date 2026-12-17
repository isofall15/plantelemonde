import { CircleCheck, CircleX, Clock, Flag, PencilLine, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import type { DisplayStatus } from "@/lib/utils/plantation-status";

type Variant = "info" | "success" | "warning" | "error";

// Un état se reconnaît à trois choses à la fois : son pictogramme, sa couleur et son nom.
export const statusLooks: Record<DisplayStatus, { variant: Variant; icon: LucideIcon; circle: string }> = {
  pending: { variant: "warning", icon: Clock, circle: "bg-accent-soft text-dark" },
  approved: { variant: "success", icon: CircleCheck, circle: "bg-success-soft text-success-text" },
  rejected: { variant: "error", icon: CircleX, circle: "bg-error-soft text-error-text" },
  flagged: { variant: "info", icon: Flag, circle: "bg-primary-soft text-primary" },
  correction: { variant: "warning", icon: PencilLine, circle: "bg-accent-soft text-dark" },
};

export function StatusBadge({ status, className }: { status: DisplayStatus; className?: string }) {
  const t = useTranslations("dashboard.status");
  const { variant, icon } = statusLooks[status];

  return (
    <Badge variant={variant} icon={icon} className={className}>
      {t(status)}
    </Badge>
  );
}
