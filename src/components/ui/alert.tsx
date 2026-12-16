import type { ReactNode } from "react";

import { cn } from "@/lib/utils/cn";

import { feedbackIcons, type FeedbackVariant } from "./feedback-icons";

const surfaces: Record<FeedbackVariant, string> = {
  info: "border-border bg-primary-soft",
  success: "border-success bg-success-soft",
  warning: "border-border bg-accent-soft",
  error: "border-error bg-error-soft",
};

type AlertProps = {
  variant: FeedbackVariant;
  title: ReactNode;
  children?: ReactNode;
  className?: string;
};

export function Alert({ variant, title, children, className }: AlertProps) {
  const { icon: Icon, color } = feedbackIcons[variant];

  return (
    <div
      role={variant === "error" ? "alert" : "status"}
      className={cn("flex items-start gap-3 rounded-lg border p-4", surfaces[variant], className)}
    >
      <Icon aria-hidden className={cn("size-6 shrink-0", color)} />
      <div className="flex min-w-0 flex-col gap-1">
        <p className={cn("text-button", color)}>{title}</p>
        {children && <div className="text-body text-dark">{children}</div>}
      </div>
    </div>
  );
}
