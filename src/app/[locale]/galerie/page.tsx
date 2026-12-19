import { GalleryScreen } from "@/components/gallery/gallery-screen";
import { initLocale } from "@/i18n/server";
import { staticMetadata } from "@/lib/seo/metadata";
import { getGalleryPage } from "@/services/gallery/read";

// Page préparée à l'avance : la même pour tout le monde, relue une fois par minute. Les filtres de
// l'adresse (`?country=…`) ne la changent pas : le navigateur demande la sélection à /api/gallery.
// Les combinaisons de filtres sont déclarées « noindex » dans next.config.ts.
// Next lit cette valeur dans le fichier, sans l'évaluer : une constante importée est refusée. Elle
// reprend GALLERY_REVALIDATE_SECONDS (60), vérifié par un test.
export const revalidate = 60;

export const generateMetadata = staticMetadata("/galerie");

export default async function GalleryPage({ params }: PageProps<"/[locale]/galerie">) {
  const locale = await initLocale(params);
  return <GalleryScreen page={await getGalleryPage(locale, 1)} number={1} />;
}
