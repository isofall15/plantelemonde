"use client";

import { Download, Share, Smartphone } from "lucide-react";
import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { dismissInstall, install, installState, subscribeInstall } from "@/lib/offline/install";

/**
 * « Gardez PlanteleMonde sur votre téléphone ». À placer après une réussite, là où l'on ne coupe
 * personne dans ce qu'il fait.
 */
export function InstallPrompt() {
  const t = useTranslations("offline.install");
  const state = useSyncExternalStore(subscribeInstall, installState, () => "none" as const);
  if (state === "none") return null;

  return (
    <Card data-install-prompt className="flex flex-col items-center gap-4 p-4 text-center md:p-6">
      <Smartphone aria-hidden className="size-16 text-primary" />
      <h3 className="text-h3">{t("title")}</h3>
      <p className="text-body text-gray">{t("description")}</p>
      {state === "prompt" ? (
        <Button size="lg" icon={Download} onClick={() => void install()} className="min-h-16 w-full px-4">
          {t("button")}
        </Button>
      ) : (
        <p className="flex items-center gap-3 text-body text-dark">
          <Share aria-hidden className="size-8 shrink-0 text-primary" />
          {t("ios")}
        </p>
      )}
      <Button variant="ghost" onClick={dismissInstall}>
        {t("later")}
      </Button>
    </Card>
  );
}
