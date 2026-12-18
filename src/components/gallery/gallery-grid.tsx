import type { GalleryCard } from "@/lib/gallery/types";

import { PlantationCard } from "./plantation-card";

type GalleryGridProps = {
  cards: readonly GalleryCard[];
  /** Pour la première page seulement : sa première photo passe avant le reste. */
  priority?: boolean;
};

/**
 * La grille : une colonne sous 768 px, deux jusqu'à 1024 px, trois jusqu'à 1280 px, quatre au-delà.
 * Les cartes d'une même ligne ont la même hauteur, le planteur est toujours tout en bas.
 */
export function GalleryGrid({ cards, priority = false }: GalleryGridProps) {
  return (
    <ul className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" data-gallery-grid>
      {cards.map((card, index) => (
        <li key={card.id} tabIndex={-1} className="min-w-0 outline-offset-4" data-gallery-card>
          <PlantationCard card={card} priority={priority && index === 0} />
        </li>
      ))}
    </ul>
  );
}
