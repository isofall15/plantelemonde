import { mainSitemap } from "@/services/seo/sitemap";

// Relu au plus une fois par heure. Next lit cette valeur sans l'évaluer : pas de constante importée.
export const revalidate = 3600;

export default mainSitemap;
