import { definePlaceholderPage } from "@/components/layout/placeholder-page";

// Page d'attente : la marketplace est construite aux Prompts 22 et 23.
const { Page, generateMetadata } = definePlaceholderPage("marketplace");

export { generateMetadata };
export default Page;
