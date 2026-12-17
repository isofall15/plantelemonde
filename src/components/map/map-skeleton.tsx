import { Map as MapIcon } from "lucide-react";

/** La place de la carte, le temps qu'elle arrive. Décorative. */
export function MapSkeleton() {
  return (
    <div aria-hidden data-map-skeleton className="flex size-full items-center justify-center bg-primary-soft text-primary motion-safe:animate-pulse">
      <MapIcon className="size-16" />
    </div>
  );
}
