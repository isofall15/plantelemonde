import type { ReactNode } from "react";

import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";

export const dynamic = "force-dynamic";

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

// Journal d'audit : administration seulement.
export default async function JournalLayout({ children, params }: Props) {
  await guardPage("/admin/journal", await initLocale(params));
  return children;
}
