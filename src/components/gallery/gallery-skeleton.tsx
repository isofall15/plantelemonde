import { useTranslations } from "next-intl";

import { Skeleton } from "@/components/ui/skeleton";

/** Quatre cartes qui se dessinent : la place des arbres pendant leur chargement. */
export function GallerySkeleton() {
  const t = useTranslations("gallery");

  return (
    <div role="status" aria-label={t("loading")} data-gallery-loading>
      <ul aria-hidden className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <li key={index} className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4 shadow-card">
            <Skeleton className="aspect-4/3 w-full rounded-md" />
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-1/2" />
          </li>
        ))}
      </ul>
    </div>
  );
}
