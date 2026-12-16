import { definePlaceholderPage } from "@/components/layout/placeholder-page";

// Page d'attente : la page est construite au Prompt 07.
const { Page, generateMetadata } = definePlaceholderPage("resetPassword");

export { generateMetadata };
export default Page;
