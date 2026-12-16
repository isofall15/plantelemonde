import { definePlaceholderPage } from "@/components/layout/placeholder-page";

// Page d'attente : l'inscription est construite au Prompt 07.
const { Page, generateMetadata } = definePlaceholderPage("signup");

export { generateMetadata };
export default Page;
