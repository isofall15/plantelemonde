import { definePlaceholderPage } from "@/components/layout/placeholder-page";

// Page d'attente : la galerie est construite au Prompt 14.
const { Page, generateMetadata } = definePlaceholderPage("gallery");

export { generateMetadata };
export default Page;
