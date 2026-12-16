import { definePlaceholderPage } from "@/components/layout/placeholder-page";

// Page d'attente : les profils publics sont construits au Prompt 14.
const { Page, generateMetadata } = definePlaceholderPage("profile");

export { generateMetadata };
export default Page;
