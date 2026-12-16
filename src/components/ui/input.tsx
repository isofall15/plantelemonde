import type { ComponentProps } from "react";

import { cn } from "@/lib/utils/cn";

import { controlClasses } from "./control-classes";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input {...props} className={cn(controlClasses, "min-h-12", className)} />;
}
