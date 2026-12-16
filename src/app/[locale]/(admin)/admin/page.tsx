import { definePlaceholderPage } from "@/components/layout/placeholder-page";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";

export const dynamic = "force-dynamic";

// Page d’attente : l’administration est construite aux prompts suivants.
const { Page, generateMetadata } = definePlaceholderPage("admin");

export { generateMetadata };

export default async function AdminPage(props: { params: Promise<{ locale: string }> }) {
  await guardPage("/admin", await initLocale(props.params));
  return Page(props);
}
