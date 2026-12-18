"use client";

import { RotateCw, TreeDeciduous } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, type MouseEvent, type ReactNode } from "react";

import { OfflineBanner } from "@/components/layout/offline-banner";
import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { useGalleryFeed } from "@/hooks/use-gallery-feed";
import { useOnline } from "@/hooks/use-online";
import { Link } from "@/i18n/navigation";
import { filterQuery, hasFilters, noFilters, type GalleryFilterValues } from "@/lib/gallery/filters";

import { GalleryGrid } from "./gallery-grid";
import { GallerySkeleton } from "./gallery-skeleton";

type GalleryFeedProps = {
  /** Les cartes de la première page, dessinées par le serveur. */
  children: ReactNode;
  /** Le curseur qui suit la page du serveur, `null` s'il n'y a rien après. */
  serverCursor: string | null;
  /** Le numéro de la page numérotée qui suit, pour le lien suivi par les moteurs de recherche. */
  nextPage: number | null;
  /** Les filtres de l'adresse. Sans eux (profil), la liste est celle du serveur et de ses suites. */
  filters?: GalleryFilterValues;
  /** Seulement pour la liste d'arbres d'un profil. */
  planter?: string;
};

// Un clic simple suit le lien ; Ctrl, Maj, la molette ou un autre bouton l'ouvrent ailleurs, et on n'y touche pas.
const isPlainClick = (event: MouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/**
 * Les arbres de la galerie : la page du serveur quand rien n'est filtré, la sélection demandée au
 * serveur sinon, et « Voir plus ». Sans JavaScript, « Voir plus » est un lien vers la page
 * suivante ; avec, il charge les arbres suivants sans quitter la page.
 */
export function GalleryFeed({ children, serverCursor, nextPage, filters = noFilters, planter }: GalleryFeedProps) {
  const t = useTranslations("gallery");
  const locale = useLocale();
  const online = useOnline();
  const query = filterQuery(filters);
  const feed = useGalleryFeed({ locale, query, planter, serverCursor });
  const container = useRef<HTMLDivElement>(null);
  const focusFrom = useRef<number | null>(null);

  const filtered = hasFilters(filters);
  const first = feed.pending;
  const empty = filtered && feed.loaded && feed.cards.length === 0;

  // Après « Voir plus », le clavier et le lecteur d'écran reprennent à la première carte ajoutée.
  useEffect(() => {
    const from = focusFrom.current;
    if (from === null || feed.status === "loading" || feed.cards.length <= from) return;
    focusFrom.current = null;
    const card = container.current?.querySelectorAll<HTMLElement>("[data-gallery-extra] [data-gallery-card]")[from];
    card?.focus();
  }, [feed.cards.length, feed.status]);

  function loadMore() {
    focusFrom.current = feed.cards.length;
    feed.loadMore();
  }

  const hasMore = feed.loaded && feed.cursor !== null;
  // Le lien de la page suivante ne vaut que tant que rien n'a été ajouté à la page du serveur.
  const asLink = !filtered && nextPage !== null && feed.cards.length === 0;

  return (
    <div ref={container} className="flex flex-col gap-6" data-gallery-feed data-gallery-status={feed.status}>
      <OfflineBanner offline={!online} message={t("offline")} />

      {!filtered && children}
      {filtered && first && <GallerySkeleton />}
      {empty && (
        <EmptyState icon={TreeDeciduous} title={t("empty.filtered.title")} description={t("empty.filtered.description")} />
      )}
      {feed.cards.length > 0 && (
        <div data-gallery-extra>
          <GalleryGrid cards={feed.cards} />
        </div>
      )}

      {feed.status === "error" && online && (
        <Alert variant="error" title={t("error.title")}>
          <Button variant="secondary" icon={RotateCw} onClick={loadMore}>
            {t("error.retry")}
          </Button>
        </Alert>
      )}

      {hasMore && feed.status !== "error" && (
        <div className="flex justify-center">
          {asLink ? (
            <Link
              href={{ pathname: "/galerie/page/[page]", params: { page: nextPage } }}
              prefetch={false}
              rel="next"
              className={buttonVariants({ variant: "secondary" })}
              onClick={(event) => {
                if (!isPlainClick(event)) return;
                event.preventDefault();
                loadMore();
              }}
              data-gallery-more
            >
              {t("more.label")}
            </Link>
          ) : (
            <Button variant="secondary" loading={feed.status === "loading"} onClick={loadMore} data-gallery-more>
              {t("more.label")}
            </Button>
          )}
        </div>
      )}

      {/* Annoncé par le lecteur d'écran : ce que « Voir plus » vient d'ajouter. */}
      <p role="status" className="sr-only">
        {feed.added > 0 && feed.status === "idle" ? t("more.added", { count: feed.added }) : ""}
      </p>
    </div>
  );
}
