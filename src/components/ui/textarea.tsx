import type { ComponentProps } from "react";

import { cn } from "@/lib/utils/cn";

import { controlClasses } from "./control-classes";

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea {...props} className={cn(controlClasses, "min-h-32 py-3", className)} />;
}
