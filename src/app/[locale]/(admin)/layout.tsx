import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

// Administration : défaut = refus. Le Prompt 07 remplacera ce refus par la vérification
// de l'identité et du rôle, côté serveur.
export default function AdminLayout(): never {
  notFound();
}
