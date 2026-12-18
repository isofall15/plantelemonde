import { BarChart3, CloudOff, House, Images, Map as MapIcon, Sprout } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { LocalTrees } from "@/components/dashboard/local-trees";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { MAIN_CONTENT_ID } from "@/constants/navigation";
import type { Locale } from "@/i18n/locales";
import { localizedPath } from "@/lib/auth/private-paths";
import { cn } from "@/lib/utils/cn";

import { RetryButton } from "./retry-button";
import { SiteLogo } from "./site-logo";

const seenPages = [
  { key: "home", href: "/", icon: House },
  { key: "gallery", href: "/galerie", icon: Images },
  { key: "map", href: "/carte", icon: MapIcon },
  { key: "statistics", href: "/statistiques", icon: BarChart3 },
] as const;

/** La page de repli, quand une page n'est pas gardée et que le réseau manque. */
export function OfflineScreen() {
  const t = useTranslations("offline.page");
  const locale = useLocale() as Locale;

  return (
    <main id={MAIN_CONTENT_ID} tabIndex={-1} className="container-page flex flex-1 flex-col items-center py-8 outline-none">
      <div className="flex w-full max-w-md flex-col items-center gap-6 text-center">
        <span className="relative flex size-48 items-center justify-center rounded-full bg-primary-soft md:size-56">
          <SiteLogo />
          <span className="absolute end-0 bottom-0 flex size-14 items-center justify-center rounded-full bg-surface text-primary shadow-card">
            <CloudOff aria-hidden className="size-8" />
          </span>
        </span>
        <h1 className="text-h2">{t("title")}</h1>
        <p className="text-body text-dark">{t("description")}</p>
        <div className="flex w-full flex-col gap-3">
          {/* Liens ordinaires : sans réseau, c'est le Service Worker qui répond. */}
          <a
            href={localizedPath("/hors-ligne/planter", locale)}
            className={cn(buttonVariants({ size: "lg" }), "min-h-16 px-4")}
          >
            <Sprout aria-hidden className="size-6 shrink-0" />
            {t("plant")}
          </a>
          <RetryButton label={t("retry")} />
        </div>
        <LocalTrees />
        <Card className="flex w-full flex-col gap-3 p-4">
          <p className="text-body text-dark">{t("seen")}</p>
          <ul className="grid grid-cols-2 gap-3">
            {seenPages.map(({ key, href, icon: Icon }) => (
              <li key={key} className="flex">
                <a
                  href={localizedPath(href, locale)}
                  className={cn(buttonVariants({ variant: "secondary" }), "w-full flex-col py-3")}
                >
                  <Icon aria-hidden className="size-7 shrink-0" />
                  {t(key)}
                </a>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </main>
  );
}
