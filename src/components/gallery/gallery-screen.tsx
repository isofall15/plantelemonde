import { ArrowLeft, ShieldCheck, TreeDeciduous } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { ClientMessages } from "@/components/layout/client-messages";
import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import { galleryLimits } from "@/constants/gallery";
import { MAIN_CONTENT_ID } from "@/constants/navigation";
import { Link } from "@/i18n/navigation";
import type { GalleryPage } from "@/lib/gallery/types";

import { GalleryExplorer } from "./gallery-explorer";
import { GalleryGrid } from "./gallery-grid";

type GalleryScreenProps = {
  /** La page de la galerie, ou `null` si la base était injoignable au moment du build. */
  page: GalleryPage | null;
  /** Numéro de la page (1 pour `/galerie`). */
  number: number;
};

/**
 * La galerie : titre, recherche, filtres, grille. Le serveur dessine la page demandée, avec ses
 * liens vers la précédente et la suivante : un moteur de recherche lit les arbres sans JavaScript.
 */
export async function GalleryScreen({ page, number }: GalleryScreenProps) {
  const t = await getTranslations("gallery");
  const nextPage = page?.nextCursor && number < galleryLimits.maxPages ? number + 1 : null;

  return (
    <div className="page-ambiance flex flex-1 flex-col">
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="container-page flex flex-1 flex-col gap-6 py-8 outline-none motion-safe:animate-rise"
      >
        <div className="flex flex-col gap-3">
          <h1 className="text-h1">{t("heading")}</h1>
          <p className="flex items-start gap-3 text-body text-gray">
            <ShieldCheck aria-hidden className="size-6 shrink-0 text-primary" />
            {t("approved")}
          </p>
        </div>

        <ClientMessages namespaces={["gallery"]}>
          <GalleryExplorer serverCursor={page?.nextCursor ?? null} nextPage={nextPage}>
            {page === null ? (
              <Alert variant="warning" title={t("unavailable")} />
            ) : page.items.length === 0 ? (
              <EmptyState icon={TreeDeciduous} title={t("empty.none.title")} description={t("empty.none.description")} />
            ) : (
              <GalleryGrid cards={page.items} priority={number === 1} />
            )}
          </GalleryExplorer>
        </ClientMessages>

        {number > 1 && (
          <nav aria-label={t("pages")} className="flex justify-center">
            <Link
              rel="prev"
              href={number === 2 ? "/galerie" : { pathname: "/galerie/page/[page]", params: { page: number - 1 } }}
              className="inline-flex min-h-12 items-center gap-2 text-button"
            >
              <ArrowLeft aria-hidden className="size-5 rtl:rotate-180" />
              {t("more.previous")}
            </Link>
          </nav>
        )}
      </main>
    </div>
  );
}
