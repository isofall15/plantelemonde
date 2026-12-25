import type { ReactNode } from "react";

import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";

export const dynamic = "force-dynamic";

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

// Données financières : administration seulement, la modération n'y entre pas.
export default async function FinancesLayout({ children, params }: Props) {
  await guardPage("/admin/finances", await initLocale(params));
  return children;
}
