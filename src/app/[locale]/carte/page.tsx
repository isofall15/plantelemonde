import { definePlaceholderPage } from "@/components/layout/placeholder-page";

// Page d'attente : la carte est construite au Prompt 13.
const { Page, generateMetadata } = definePlaceholderPage("map");

export { generateMetadata };
export default Page;
