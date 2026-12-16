import { cva, type VariantProps } from "class-variance-authority";
import { LoaderCircle, type LucideIcon } from "lucide-react";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils/cn";

/** Exporté pour donner l'apparence d'un bouton à un lien : `className={buttonVariants()}`. */
export const buttonVariants = cva(
  [
    "inline-flex min-w-12 cursor-pointer items-center justify-center gap-2 rounded-md border",
    "text-button text-center no-underline transition-[background-color,border-color,transform]",
    "motion-safe:active:scale-[0.98]",
    "disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100",
    "aria-busy:cursor-progress",
  ],
  {
    variants: {
      variant: {
        primary:
          "border-primary bg-primary text-surface enabled:hover:border-primary-dark enabled:hover:bg-primary-dark [a&]:hover:border-primary-dark [a&]:hover:bg-primary-dark",
        secondary:
          "border-primary bg-surface text-primary enabled:hover:bg-primary-soft [a&]:hover:bg-primary-soft",
        accent:
          "border-accent bg-accent text-dark enabled:hover:border-dark [a&]:hover:border-dark",
        ghost:
          "border-transparent bg-transparent text-primary enabled:hover:bg-primary-soft [a&]:hover:bg-primary-soft",
        destructive:
          "border-error bg-surface text-error-text enabled:hover:bg-error-soft [a&]:hover:bg-error-soft",
      },
      size: {
        md: "min-h-12 px-6 py-2",
        lg: "min-h-14 px-8 py-3",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

type ButtonProps = ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    loading?: boolean;
    /** Icône affichée avant le libellé ; remplacée par l'indicateur pendant le chargement. */
    icon?: LucideIcon;
  };

export function Button({
  variant,
  size,
  loading = false,
  icon: Icon,
  disabled = false,
  type = "button",
  className,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
    >
      {loading ? (
        <LoaderCircle aria-hidden className="size-5 shrink-0 motion-safe:animate-spin" />
      ) : (
        Icon && <Icon aria-hidden className="size-5 shrink-0" />
      )}
      {children}
    </button>
  );
}
