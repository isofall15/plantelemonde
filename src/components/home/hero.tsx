import { Map as MapIcon, Sprout } from "lucide-react";
import { useTranslations } from "next-intl";

import { SiteLogo } from "@/components/layout/site-logo";
import { buttonVariants } from "@/components/ui/button";
import { SITE_NAME } from "@/constants/site";
import { Link } from "@/i18n/navigation";

/**
 * Le bandeau : le slogan, une phrase, et les deux chemins. Pas de photo de fond : la lumière et le
 * feuillage du gabarit suffisent, et le texte reste lisible sur la plus lente des connexions.
 */
export function Hero() {
  const t = useTranslations("home");

  return (
    <section aria-labelledby="accueil-titre" data-section="accueil-titre" className="flex w-full flex-col items-center gap-6 py-12 text-center md:py-20">
      <SiteLogo />
      <p className="text-h3">{SITE_NAME}</p>
      <h1 id="accueil-titre" className="max-w-3xl text-h1 text-balance">
        {t("slogan")}
      </h1>
      <p className="max-w-xl text-body text-gray text-balance">{t("hero.lead")}</p>
      <div className="mt-2 flex w-full max-w-sm flex-col gap-3 sm:w-auto sm:max-w-none sm:flex-row">
        <Link href="/planter" prefetch={false} className={buttonVariants({ size: "lg" })}>
          <Sprout aria-hidden className="size-6 shrink-0" />
          {t("hero.plant")}
        </Link>
        <Link href="/carte" prefetch={false} className={buttonVariants({ variant: "secondary", size: "lg" })}>
          <MapIcon aria-hidden className="size-6 shrink-0" />
          {t("hero.map")}
        </Link>
      </div>
      <p className="text-caption text-gray">{t("signature")}</p>
    </section>
  );
}
