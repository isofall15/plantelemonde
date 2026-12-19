import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { CountriesScreen } from "@/components/statistics/countries-screen";
import { initLocale } from "@/i18n/server";
import { pageMetadata } from "@/lib/seo/metadata";
import { RANKING_PAGES } from "@/lib/statistics/ranking";
import { rankingPageSchema } from "@/lib/validations/statistics";
import { getCountryRanking } from "@/services/statistics/read";

export const revalidate = 60;

// Seules les adresses préparées au build existent (dynamicParams = false) : on prépare donc toutes
// les pages que le classement pourra remplir. Celles qui sont encore vides le disent. Ce réglage
// est ici et non dans le layout racine : la galerie et les profils publics ont besoin d'adresses
// préparées à la première visite (D-061).
export const dynamicParams = false;

export function generateStaticParams() {
  return Array.from({ length: RANKING_PAGES }, (_, index) => ({ page: String(index + 1) }));
}

type Props = PageProps<"/[locale]/statistiques/pays/[page]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const page = rankingPageSchema.safeParse((await params).page);
  if (!page.success) return {};

  const t = await getTranslations({ locale, namespace: "stats.ranking" });
  const seo = await getTranslations({ locale, namespace: "seo" });
  // La première page porte les textes du classement ; les suivantes s'en distinguent par leur numéro.
  const first = page.data === 1;
  const title = t("title");
  const description = t("description");
  return pageMetadata(locale, {
    href: { pathname: "/statistiques/pays/[page]", params: { page: String(page.data) } },
    title: first ? title : seo("rankingPageTitle", { title, page: page.data }),
    description: first ? description : seo("rankingPageDescription", { description, page: page.data }),
  });
}

export default async function CountryRankingPage({ params }: Props) {
  const locale = await initLocale(params);
  const page = rankingPageSchema.safeParse((await params).page);
  if (!page.success) notFound();

  return <CountriesScreen ranking={await getCountryRanking(locale, page.data)} />;
}
