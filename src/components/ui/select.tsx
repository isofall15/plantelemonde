import { ChevronDown } from "lucide-react";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils/cn";

import { controlClasses } from "./control-classes";

// Liste déroulante native : accessible d'origine, familière sur mobile et sans JavaScript.
export function Select({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <div className="relative w-full">
      <select {...props} className={cn(controlClasses, "min-h-12 appearance-none pe-12", className)}>
        {children}
      </select>
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute inset-y-0 end-4 my-auto size-6 text-primary"
      />
    </div>
  );
}
