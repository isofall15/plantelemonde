import { definePlaceholderPage } from "@/components/layout/placeholder-page";

// Page d'attente : la page est construite au Prompt 15.
const { Page, generateMetadata } = definePlaceholderPage("partners");

export { generateMetadata };
export default Page;
