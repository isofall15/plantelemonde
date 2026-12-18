"use client";

import { LogIn } from "lucide-react";
import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { Locale } from "@/i18n/locales";
import { localizedPath } from "@/lib/auth/private-paths";
import { hasSignedInHint } from "@/lib/auth/session-hint";
import type { Identity } from "@/lib/offline/identity";
import { cn } from "@/lib/utils/cn";

const Loading = () => <Skeleton aria-busy className="h-96 w-full" />;

// Chargé à la demande : le budget de JavaScript de cette page publique reste tenu. Ses fichiers
// sont installés d'avance par le Service Worker, qui les trouve de proche en proche.
const PlantWizard = dynamic(() => import("./plant-wizard").then((module) => module.PlantWizard), {
  ssr: false,
  loading: Loading,
});

/**
 * Le formulaire sans réseau. La page est la même pour tout le monde : la personne vient de la base
 * du téléphone, où elle a été notée lors de sa dernière visite connectée.
 */
export function OfflinePlanter() {
  const t = useTranslations("offline.planter");
  const locale = useLocale() as Locale;
  // `undefined` : on cherche encore.
  const [identity, setIdentity] = useState<Identity | null | undefined>(undefined);

  useEffect(() => {
    void (async () => {
      try {
        if (!hasSignedInHint(document.cookie)) return setIdentity(null);
        const { readIdentity } = await import("@/lib/offline/identity");
        setIdentity(await readIdentity());
      } catch {
        setIdentity(null);
      }
    })();
  }, []);

  if (identity === undefined) return <Loading />;
  if (identity) return <PlantWizard userId={identity.userId} planter={identity.planter} />;

  return (
    <Card className="flex w-full flex-col items-center gap-4 text-center">
      <LogIn aria-hidden className="size-16 text-primary" />
      <h2 className="text-h3">{t("needsLogin")}</h2>
      <p className="text-body text-gray">{t("needsLoginHelp")}</p>
      <a href={localizedPath("/", locale)} className={cn(buttonVariants({ size: "lg" }), "px-4")}>
        {t("home")}
      </a>
    </Card>
  );
}
