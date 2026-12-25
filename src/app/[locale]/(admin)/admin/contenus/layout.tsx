import type { ReactNode } from "react";

import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";

export const dynamic = "force-dynamic";

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

// Contenus publics : administration seulement.
export default async function ContentLayout({ children, params }: Props) {
  await guardPage("/admin/contenus", await initLocale(params));
  return children;
}
