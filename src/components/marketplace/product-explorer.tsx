"use client";

import { RotateCw, Store } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, type ReactNode } from "react";

import { OfflineBanner } from "@/components/layout/offline-banner";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { useCursorFeed } from "@/hooks/use-cursor-feed";
import { useOnline } from "@/hooks/use-online";
import { useProductFilters } from "@/hooks/use-product-filters";
import { fetchProducts } from "@/lib/products/client";
import { filterQuery, hasFilters } from "@/lib/products/filters";
import type { ProductCategory } from "@/lib/products/types";

import { ProductFilters } from "./product-filters";
import { ProductGrid } from "./product-grid";

type ProductExplorerProps = {
  categories: readonly ProductCategory[];
  /** La première page, dessinée par le serveur. */
  children: ReactNode;
  serverCursor: string | null;
};

/**
 * La liste des produits avec sa recherche et ses filtres, tenus dans l'adresse : un lien partagé
 * montre la même sélection. Sans filtre, la page du serveur est montrée telle quelle.
 */
export function ProductExplorer({ categories, children, serverCursor }: ProductExplorerProps) {
  const t = useTranslations("marketplace.list");
  const online = useOnline();
  const [filters, setFilters] = useProductFilters();
  const query = filterQuery(filters);
  const fetchPage = useCallback(
    (cursor: string | null, signal: AbortSignal) => fetchProducts(query, cursor, signal),
    [query],
  );
  const feed = useCursorFeed({ query, serverCursor, fetchPage });
  const container = useRef<HTMLDivElement>(null);
  const focusFrom = useRef<number | null>(null);
  const filtered = hasFilters(filters);

  // Après « Voir plus », le clavier et le lecteur d'écran reprennent à la première carte ajoutée.
  useEffect(() => {
    const from = focusFrom.current;
    if (from === null || feed.status === "loading" || feed.items.length <= from) return;
    focusFrom.current = null;
    container.current?.querySelectorAll<HTMLElement>("[data-product-extra] [data-product-card]")[from]?.focus();
  }, [feed.items.length, feed.status]);

  function loadMore() {
    focusFrom.current = feed.items.length;
    feed.loadMore();
  }

  return (
    <div ref={container} className="flex flex-col gap-6" data-product-feed data-product-status={feed.status}>
      <ProductFilters value={filters} onChange={setFilters} categories={categories} />
      <OfflineBanner offline={!online} message={t("offline")} />

      {!filtered && children}
      {filtered && feed.pending && (
        <p role="status" className="text-center text-body text-gray">
          {t("loading")}
        </p>
      )}
      {filtered && feed.loaded && feed.items.length === 0 && (
        <EmptyState icon={Store} title={t("empty.filtered.title")} description={t("empty.filtered.description")} />
      )}
      {feed.items.length > 0 && (
        <div data-product-extra>
          <ProductGrid products={feed.items} />
        </div>
      )}

      {feed.status === "error" && online && (
        <Alert variant="error" title={t("error.title")}>
          <Button variant="secondary" icon={RotateCw} onClick={loadMore}>
            {t("error.retry")}
          </Button>
        </Alert>
      )}
      {feed.loaded && feed.cursor !== null && feed.status !== "error" && (
        <div className="flex justify-center">
          <Button variant="secondary" loading={feed.status === "loading"} onClick={loadMore} data-product-more>
            {t("more.label")}
          </Button>
        </div>
      )}

      {/* Annoncé par le lecteur d'écran : ce que « Voir plus » vient d'ajouter. */}
      <p role="status" className="sr-only">
        {feed.added > 0 && feed.status === "idle" ? t("more.added", { count: feed.added }) : ""}
      </p>
    </div>
  );
}
