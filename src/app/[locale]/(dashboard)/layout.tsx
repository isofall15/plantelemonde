import type { Metadata } from "next";
import type { ReactNode } from "react";

import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

// Espace personnel : compte actif exigé. Chaque page de la zone rappelle la même garde.
export default async function DashboardLayout({ children, params }: Props) {
  await guardPage("/dashboard", await initLocale(params));
  return children;
}
