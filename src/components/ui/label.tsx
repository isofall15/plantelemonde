import type { ComponentProps } from "react";

import { cn } from "@/lib/utils/cn";

export function Label({ className, ...props }: ComponentProps<"label">) {
  return <label {...props} className={cn("text-body font-medium text-dark", className)} />;
}
