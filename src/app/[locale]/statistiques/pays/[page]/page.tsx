import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { CountriesScreen } from "@/components/statistics/countries-screen";
import { initLocale } from "@/i18n/server";
import { RANKING_PAGES } from "@/lib/statistics/ranking";
import { rankingPageSchema } from "@/lib/validations/statistics";
import { getCountryRanking } from "@/services/statistics/read";

export const revalidate = 60;

// Le layout racine n'accepte que les adresses préparées au build (dynamicParams = false) : on
// prépare donc toutes les pages que le classement pourra remplir. Celles qui sont encore vides
// le disent.
export function generateStaticParams() {
  return Array.from({ length: RANKING_PAGES }, (_, index) => ({ page: String(index + 1) }));
}

type Props = PageProps<"/[locale]/statistiques/pays/[page]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "stats.ranking" });
  return { title: t("title"), description: t("description") };
}

export default async function CountryRankingPage({ params }: Props) {
  const locale = await initLocale(params);
  const page = rankingPageSchema.safeParse((await params).page);
  if (!page.success) notFound();

  return <CountriesScreen ranking={await getCountryRanking(locale, page.data)} />;
}
