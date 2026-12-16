import { definePlaceholderPage } from "@/components/layout/placeholder-page";

// Page d'attente : les boutiques sont construites au Prompt 22.
const { Page, generateMetadata } = definePlaceholderPage("shop");

export { generateMetadata };
export default Page;
