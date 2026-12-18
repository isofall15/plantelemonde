import { Sprout } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { PageSection } from "@/components/layout/page-section";
import { AnimatedCounter } from "@/components/statistics/animated-counter";
import { Card } from "@/components/ui/card";

type WorldCounterProps = {
  /** `null` tant que la base est injoignable : aucun chiffre n'est alors affiché. */
  trees: number | null;
  /** Relit le chiffre chaque minute. Faux dans les aperçus à données fixes. */
  live: boolean;
};

export function WorldCounter({ trees, live }: WorldCounterProps) {
  const t = useTranslations("home.counter");
  const locale = useLocale();

  return (
    <PageSection id="compteur" title={t("title")} subtitle={t("subtitle")}>
      <Card className="flex w-full max-w-md flex-col items-center gap-2 px-4 py-8 text-center" data-world-counter>
        <span aria-hidden className="flex size-16 items-center justify-center rounded-full bg-primary-soft text-primary">
          <Sprout className="size-9" />
        </span>
        {trees === null ? (
          <p className="text-body text-gray">{t("unavailable")}</p>
        ) : (
          <>
            <p className="text-h1 text-primary">
              <AnimatedCounter value={trees} locale={locale} source={live ? "/api/statistics/summary" : undefined} />
            </p>
            <p className="text-h3">{t("label", { count: trees })}</p>
          </>
        )}
      </Card>
    </PageSection>
  );
}
