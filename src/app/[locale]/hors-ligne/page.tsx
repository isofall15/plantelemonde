import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { ClientMessages } from "@/components/layout/client-messages";
import { OfflineScreen } from "@/components/layout/offline-screen";
import { initLocale } from "@/i18n/server";

// Préparée à l'avance et installée par le Service Worker : aucune donnée, la même pour tout le monde.

export async function generateMetadata({ params }: PageProps<"/[locale]/hors-ligne">): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "offline.page" });
  return { title: t("title"), description: t("description"), robots: { index: false } };
}

export default async function OfflinePage({ params }: PageProps<"/[locale]/hors-ligne">) {
  await initLocale(params);
  return (
    <ClientMessages namespaces={["offline"]}>
      <OfflineScreen />
    </ClientMessages>
  );
}
