import { ArrowRight, Sprout } from "lucide-react";
import { useTranslations } from "next-intl";

import { PlantationCard } from "@/components/gallery/plantation-card";
import { PageSection } from "@/components/layout/page-section";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Link } from "@/i18n/navigation";
import type { GalleryCard } from "@/lib/gallery/types";

/** Les six derniers arbres approuvés. */
export function LatestPlantations({ cards }: { cards: readonly GalleryCard[] | null }) {
  const t = useTranslations("home.latest");

  return (
    <PageSection id="derniers-arbres" title={t("title")} subtitle={t("subtitle")}>
      {cards?.length ? (
        <>
          <ul className="grid w-full grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {cards.map((card) => (
              <li key={card.id} className="min-w-0">
                <PlantationCard card={card} />
              </li>
            ))}
          </ul>
          <Link href="/galerie" prefetch={false} className={buttonVariants({ variant: "secondary" })}>
            {t("all")}
            <ArrowRight aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
          </Link>
        </>
      ) : (
        <EmptyState icon={Sprout} title={t("emptyTitle")} description={t("emptyText")} />
      )}
    </PageSection>
  );
}
