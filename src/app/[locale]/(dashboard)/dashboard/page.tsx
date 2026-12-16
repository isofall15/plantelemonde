import { definePlaceholderPage } from "@/components/layout/placeholder-page";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";

export const dynamic = "force-dynamic";

// Page d’attente : l’espace personnel est construit aux prompts suivants.
const { Page, generateMetadata } = definePlaceholderPage("dashboard");

export { generateMetadata };

export default async function DashboardPage(props: { params: Promise<{ locale: string }> }) {
  await guardPage("/dashboard", await initLocale(props.params));
  return Page(props);
}
