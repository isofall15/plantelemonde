"use client";

import { useLocale } from "next-intl";
import { useState, type ReactNode } from "react";

import { useGalleryFilters } from "@/hooks/use-gallery-filters";
import { useMapReferences } from "@/hooks/use-map-references";

import { GalleryFeed } from "./gallery-feed";
import { GalleryFilters } from "./gallery-filters";
import { GallerySearch } from "./gallery-search";

type GalleryExplorerProps = {
  /** Les cartes de la page, dessinées par le serveur. */
  children: ReactNode;
  serverCursor: string | null;
  nextPage: number | null;
};

/**
 * La galerie avec sa recherche et ses filtres. Ils vivent dans l'adresse de la page : un lien
 * partagé montre la même sélection. Sans filtre, la page du serveur est montrée telle quelle.
 */
export function GalleryExplorer({ children, serverCursor, nextPage }: GalleryExplorerProps) {
  const locale = useLocale();
  const [filters, setFilters] = useGalleryFilters();
  const [opened, setOpened] = useState(false);
  const references = useMapReferences(locale, opened);

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:items-start">
        <GallerySearch value={filters} onChange={setFilters} />
        <div className="lg:pt-8">
          <GalleryFilters value={filters} onChange={setFilters} references={references} onOpen={() => setOpened(true)} />
        </div>
      </div>
      <GalleryFeed filters={filters} serverCursor={serverCursor} nextPage={nextPage}>
        {children}
      </GalleryFeed>
    </div>
  );
}
