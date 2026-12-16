import { cva, type VariantProps } from "class-variance-authority";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils/cn";

const badgeVariants = cva("inline-flex items-center gap-2 rounded-sm px-3 py-1 text-caption", {
  variants: {
    variant: {
      info: "bg-primary-soft text-primary",
      success: "bg-success-soft text-success-text",
      warning: "bg-accent-soft text-dark",
      error: "bg-error-soft text-error-text",
    },
  },
});

type BadgeProps = {
  variant: NonNullable<VariantProps<typeof badgeVariants>["variant"]>;
  /** Obligatoire : un statut n'est jamais transmis par la couleur seule. */
  icon: LucideIcon;
  children: ReactNode;
  className?: string;
};

export function Badge({ variant, icon: Icon, children, className }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)}>
      <Icon aria-hidden className="size-5 shrink-0" />
      {children}
    </span>
  );
}
