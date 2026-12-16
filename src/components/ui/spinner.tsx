import { LoaderCircle } from "lucide-react";

import { cn } from "@/lib/utils/cn";

type SpinnerProps = {
  /** Annoncé aux lecteurs d'écran. */
  label: string;
  className?: string;
};

export function Spinner({ label, className }: SpinnerProps) {
  return (
    <span role="status" className={cn("inline-flex text-primary", className)}>
      <LoaderCircle aria-hidden className="size-8 motion-safe:animate-spin" />
      <span className="sr-only">{label}</span>
    </span>
  );
}
