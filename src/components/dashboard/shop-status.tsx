import { CalendarX, CircleCheck, Clock, Lock, PencilLine, ShieldAlert, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import type { ShopState } from "@/lib/shops/period";

// Un état se reconnaît à trois choses à la fois : son pictogramme, sa couleur et son nom.
const looks: Record<ShopState, { variant: "info" | "success" | "warning" | "error"; icon: LucideIcon }> = {
  draft: { variant: "warning", icon: PencilLine },
  active: { variant: "success", icon: CircleCheck },
  expiring: { variant: "warning", icon: Clock },
  expired: { variant: "error", icon: CalendarX },
  moderated: { variant: "error", icon: ShieldAlert },
  closed: { variant: "info", icon: Lock },
};

export function ShopStatusBadge({ state }: { state: ShopState }) {
  const t = useTranslations("dashboard.shops.state");
  const { variant, icon } = looks[state];

  return (
    <Badge variant={variant} icon={icon}>
      {t(state)}
    </Badge>
  );
}
