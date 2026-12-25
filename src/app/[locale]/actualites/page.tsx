import { NewsScreen } from "@/components/content/news-screen";
import { initLocale } from "@/i18n/server";
import { staticMetadata } from "@/lib/seo/metadata";
import { getNews } from "@/services/content/read";

// Page préparée à l'avance, relue après une publication (étiquette « content ») ou toutes les cinq minutes.
export const revalidate = 300;

export const generateMetadata = staticMetadata("/actualites");

export default async function NewsPage({ params }: PageProps<"/[locale]/actualites">) {
  const locale = await initLocale(params);
  return <NewsScreen news={await getNews(locale, 1)} />;
}
