import { definePlaceholderPage } from "@/components/layout/placeholder-page";

// Page d'attente : les dons sont construits au Prompt 21 (D-022).
const { Page, generateMetadata } = definePlaceholderPage("donate");

export { generateMetadata };
export default Page;
