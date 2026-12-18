import { Skeleton } from "@/components/ui/skeleton";
import { MAIN_CONTENT_ID } from "@/constants/navigation";

/**
 * Forme d'attente d'une page, affichée par les fichiers loading.tsx pendant une navigation.
 * Sans texte : un fichier loading.tsx ne connaît pas la langue, et la demander à la requête
 * ferait perdre le rendu statique.
 */
export function PageSkeleton() {
  return (
    <div data-page-skeleton className="page-ambiance flex flex-1 flex-col">
      <main
        id={MAIN_CONTENT_ID}
        aria-busy
        className="container-page flex min-h-dvh flex-1 flex-col items-center justify-center gap-6 py-12"
      >
        <Skeleton className="size-28 rounded-full" />
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-6 w-72 max-w-full" />
      </main>
    </div>
  );
}
