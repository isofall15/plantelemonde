import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

// Espace personnel : défaut = refus. Le Prompt 07 remplacera ce refus par la vérification
// de l'identité, côté serveur.
export default function DashboardLayout(): never {
  notFound();
}
