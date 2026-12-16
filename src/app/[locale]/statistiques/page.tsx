import { definePlaceholderPage } from "@/components/layout/placeholder-page";

// Page d'attente : les statistiques sont construites au Prompt 12.
const { Page, generateMetadata } = definePlaceholderPage("statistics");

export { generateMetadata };
export default Page;
