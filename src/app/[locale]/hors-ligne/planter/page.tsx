import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { ClientMessages } from "@/components/layout/client-messages";
import { OfflinePlanter } from "@/components/plantations/offline-planter";
import { MAIN_CONTENT_ID } from "@/constants/navigation";
import { WIZARD_MESSAGES } from "@/constants/offline";
import { initLocale } from "@/i18n/server";

// Préparée à l'avance et installée par le Service Worker : le formulaire ne porte aucune donnée,
// la personne vient de la base de son téléphone.

export async function generateMetadata({ params }: PageProps<"/[locale]/hors-ligne/planter">): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "offline.planter" });
  return { title: t("title"), description: t("description"), robots: { index: false } };
}

export default async function OfflinePlantPage({ params }: PageProps<"/[locale]/hors-ligne/planter">) {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "offline.planter" });

  return (
    <main id={MAIN_CONTENT_ID} tabIndex={-1} className="container-page flex flex-1 flex-col items-center py-6 outline-none">
      <div className="flex w-full max-w-md flex-col gap-6">
        <h1 className="text-center text-h3">{t("title")}</h1>
        <p className="text-center text-body text-gray">{t("description")}</p>
        <ClientMessages namespaces={["offline.planter", ...WIZARD_MESSAGES]}>
          <OfflinePlanter />
        </ClientMessages>
      </div>
    </main>
  );
}
