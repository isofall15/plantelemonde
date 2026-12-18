import { useTranslations } from "next-intl";
import type { ComponentProps } from "react";

import { ClientMessages } from "@/components/layout/client-messages";
import { PlantWizard, type Revision } from "@/components/plantations/plant-wizard";
import { WIZARD_MESSAGES } from "@/constants/offline";

import { DashboardShell } from "./dashboard-shell";

type ReviseScreenProps = {
  userId: string;
  planter: ComponentProps<typeof PlantWizard>["planter"];
  revision: Revision;
};

/** « Corriger et renvoyer » : l'assistant « Planter un arbre », ouvert sur un arbre déjà déclaré. */
export function ReviseScreen(props: ReviseScreenProps) {
  const t = useTranslations("dashboard.revise");

  return (
    <DashboardShell current="trees" title={t("title")}>
      <div className="mx-auto w-full max-w-md">
        <ClientMessages namespaces={WIZARD_MESSAGES}>
          <PlantWizard {...props} />
        </ClientMessages>
      </div>
    </DashboardShell>
  );
}
