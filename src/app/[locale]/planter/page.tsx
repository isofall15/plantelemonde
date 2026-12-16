import { definePlaceholderPage } from "@/components/layout/placeholder-page";

// Page d'attente : le formulaire « Planter un arbre » est construit au Prompt 09.
const { Page, generateMetadata } = definePlaceholderPage("plant");

export { generateMetadata };
export default Page;
