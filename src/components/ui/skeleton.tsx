import { cn } from "@/lib/utils/cn";

/** Forme d'attente, purement décorative. Sa taille se donne avec `className`. */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("rounded-md bg-primary-soft motion-safe:animate-pulse", className)} />
  );
}
