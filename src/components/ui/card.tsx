import type { ComponentProps } from "react";

import { cn } from "@/lib/utils/cn";

export function Card({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      {...props}
      className={cn("rounded-lg border border-border bg-surface p-6 text-dark shadow-card", className)}
    />
  );
}
