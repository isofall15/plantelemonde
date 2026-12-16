import { notFound } from "next/navigation";

import { initLocale } from "@/i18n/server";

// Attrape les adresses qui ne correspondent à aucune page, pour répondre 404 dans la langue
// de la personne, avec l'en-tête et le pied de page. Ne pas poser de loading.tsx au-dessus :
// la réponse commencerait en 200 avant que notFound() soit atteint.
export default async function UnknownPage({ params }: { params: Promise<{ locale: string }> }) {
  await initLocale(params);
  notFound();
}
