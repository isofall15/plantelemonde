import { Skeleton } from "@/components/ui/skeleton";
import { MAIN_CONTENT_ID } from "@/constants/navigation";

/** Forme d'attente des statistiques : le compteur, les trois chiffres clés, puis la courbe. */
export function StatisticsSkeleton() {
  return (
    <div data-page-skeleton className="page-ambiance flex flex-1 flex-col">
      <main id={MAIN_CONTENT_ID} aria-busy className="container-page flex min-h-dvh flex-1 flex-col gap-8 py-12">
        <div className="flex flex-col items-center gap-6">
          <Skeleton className="size-28 rounded-full" />
          <Skeleton className="h-10 w-56" />
        </div>
        <Skeleton className="h-56 rounded-lg" />
        <div className="grid grid-cols-3 gap-2 md:gap-4">
          <Skeleton className="h-36 rounded-lg" />
          <Skeleton className="h-36 rounded-lg" />
          <Skeleton className="h-36 rounded-lg" />
        </div>
        <Skeleton className="h-72 rounded-lg" />
      </main>
    </div>
  );
}
