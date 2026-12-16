import { definePlaceholderPage } from "@/components/layout/placeholder-page";

// Page d'attente : la vérification est construite au Prompt 07.
const { Page, generateMetadata } = definePlaceholderPage("verification");

export { generateMetadata };
export default Page;
