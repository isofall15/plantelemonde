import type { Metadata } from "next";
import type { ReactNode } from "react";

import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

// Déclarer un arbre demande un compte actif.
export default async function PlantLayout({ children, params }: Props) {
  await guardPage("/planter", await initLocale(params));
  return children;
}
