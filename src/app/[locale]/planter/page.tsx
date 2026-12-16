import { definePlaceholderPage } from "@/components/layout/placeholder-page";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";

export const dynamic = "force-dynamic";

// Page d’attente : le formulaire « Planter un arbre » est construit au Prompt 09.
const { Page, generateMetadata } = definePlaceholderPage("plant");

export { generateMetadata };

export default async function PlantPage(props: { params: Promise<{ locale: string }> }) {
  await guardPage("/planter", await initLocale(props.params));
  return Page(props);
}
