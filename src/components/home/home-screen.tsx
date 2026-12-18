import { MAIN_CONTENT_ID } from "@/constants/navigation";
import type { FeaturedPlanter, GalleryCard } from "@/lib/gallery/types";
import type { Partner } from "@/lib/partners/types";
import type { StatisticsSummary } from "@/services/statistics/read";

import { Hero } from "./hero";
import { Join } from "./join";
import { KeyFigures } from "./key-figures";
import { LatestPlantations } from "./latest-plantations";
import { MapSection } from "./map-section";
import { Mission } from "./mission";
import { PartnersStrip } from "./partners-strip";
import { Planters } from "./planters";
import { WorldCounter } from "./world-counter";

export type HomeData = {
  summary: StatisticsSummary | null;
  latest: readonly GalleryCard[] | null;
  planters: readonly FeaturedPlanter[] | null;
  partners: readonly Partner[] | null;
};

/** L'accueil, dans l'ordre du cahier des charges. `live` : le compteur se tient à jour. */
export function HomeScreen({ summary, latest, planters, partners, live = false }: HomeData & { live?: boolean }) {
  return (
    <div className="page-ambiance flex flex-1 flex-col">
      <main id={MAIN_CONTENT_ID} tabIndex={-1} className="container-page flex flex-1 flex-col items-center outline-none motion-safe:animate-rise">
        <Hero />
        <WorldCounter trees={summary?.trees ?? null} live={live} />
        <Mission />
        <KeyFigures summary={summary} />
        <MapSection />
        <LatestPlantations cards={latest} />
        <Planters planters={planters} />
        <PartnersStrip partners={partners} />
        <Join />
      </main>
      <div aria-hidden className="scenery" />
    </div>
  );
}
