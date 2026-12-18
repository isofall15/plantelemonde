import { ArrowRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { PageSection } from "@/components/layout/page-section";
import { MapPreview } from "@/components/map/map-preview";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

/** La carte mondiale miniature, avec le chemin vers la carte complète. */
export function MapSection() {
  const t = useTranslations("home.map");
  const locale = useLocale();

  return (
    <PageSection id="accueil-carte" title={t("title")} subtitle={t("subtitle")}>
      <div className="flex w-full max-w-3xl flex-col items-center gap-6">
        <MapPreview locale={locale} label={t("label")} />
        <Link href="/carte" prefetch={false} className={buttonVariants({ variant: "secondary" })}>
          {t("open")}
          <ArrowRight aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
        </Link>
      </div>
    </PageSection>
  );
}
