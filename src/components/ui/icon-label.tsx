import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils/cn";

type IconLabelProps = {
  icon: LucideIcon;
  /** Libellé court : un ou deux mots. */
  label: ReactNode;
  /** Taille du pictogramme en pixels, 32 au minimum. */
  size?: 32 | 40 | 48;
  className?: string;
};

/**
 * Pictogramme et libellé d'une action principale, pour les personnes qui lisent peu ou pas.
 * À placer dans un bouton ou un lien.
 */
export function IconLabel({ icon: Icon, label, size = 32, className }: IconLabelProps) {
  return (
    <span className={cn("flex min-h-12 min-w-12 flex-col items-center justify-center gap-2 text-center", className)}>
      <Icon aria-hidden size={size} className="shrink-0" />
      <span className="text-button">{label}</span>
    </span>
  );
}
