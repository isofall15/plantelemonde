import { ShieldCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { ClientMessages } from "@/components/layout/client-messages";
import { MAIN_CONTENT_ID } from "@/constants/navigation";

import { MapExplorer } from "./map-explorer";

/** La page de la carte mondiale. Le titre et l'avertissement arrivent en HTML, avant tout script. */
export async function MapScreen() {
  const t = await getTranslations("map");

  return (
    <div className="page-ambiance flex flex-1 flex-col">
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="container-page flex flex-1 flex-col gap-6 py-8 outline-none motion-safe:animate-rise"
      >
        <div className="flex flex-col gap-3">
          <h1 className="text-h1">{t("heading")}</h1>
          <p className="flex items-start gap-3 text-body text-gray">
            <ShieldCheck aria-hidden className="size-6 shrink-0 text-primary" />
            {t("approximate")}
          </p>
        </div>
        <ClientMessages namespaces={["map"]}>
          <MapExplorer />
        </ClientMessages>
      </main>
    </div>
  );
}
