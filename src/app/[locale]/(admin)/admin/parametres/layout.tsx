import type { ReactNode } from "react";

import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";

export const dynamic = "force-dynamic";

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

// Réglages du site : administration seulement.
export default async function SettingsLayout({ children, params }: Props) {
  await guardPage("/admin/parametres", await initLocale(params));
  return children;
}
