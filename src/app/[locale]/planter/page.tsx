import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { ClientMessages } from "@/components/layout/client-messages";
import { PlantWizard } from "@/components/plantations/plant-wizard";
import { MAIN_CONTENT_ID } from "@/constants/navigation";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { getPlanter } from "@/services/plantations/planter";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "pages" });
  return { title: t("plant.title"), description: t("plant.description") };
}

export default async function PlantPage({ params }: Props) {
  const user = await guardPage("/planter", await initLocale(params));
  const planter = await getPlanter(user.id);
  const t = await getTranslations("pages");

  return (
    <main id={MAIN_CONTENT_ID} tabIndex={-1} className="container-page flex flex-1 flex-col items-center py-6 outline-none">
      <div className="flex w-full max-w-md flex-col gap-6">
        <h1 className="text-center text-h3">{t("plant.title")}</h1>
        <ClientMessages namespaces={["plant"]}>
          <PlantWizard userId={user.id} planter={planter} />
        </ClientMessages>
      </div>
    </main>
  );
}
