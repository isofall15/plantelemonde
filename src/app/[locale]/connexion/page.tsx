import { definePlaceholderPage } from "@/components/layout/placeholder-page";

// Page d'attente : la connexion est construite au Prompt 07.
const { Page, generateMetadata } = definePlaceholderPage("login");

export { generateMetadata };
export default Page;
