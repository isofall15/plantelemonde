import { LogIn, Sprout, UserPlus } from "lucide-react";
import { useTranslations } from "next-intl";

import { PageSection } from "@/components/layout/page-section";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { accountNavigation } from "@/constants/navigation";
import { Link } from "@/i18n/navigation";

import { JoinActions } from "./join-actions";

/** L'appel à rejoindre : inscription et connexion pour un visiteur, « Planter » pour un membre. */
export function Join() {
  const t = useTranslations("home.join");
  const nav = useTranslations("nav");
  const [login, signup] = accountNavigation;

  return (
    <PageSection id="rejoindre" title={t("title")}>
      <Card className="flex w-full max-w-2xl flex-col items-center gap-6 py-8 text-center">
        <p className="text-body">{t("text")}</p>
        <div className="flex w-full max-w-sm flex-col gap-3 sm:w-auto sm:max-w-none sm:flex-row">
          <JoinActions
            visitor={
              <>
                <Link href={signup.href} prefetch={false} className={buttonVariants({ size: "lg" })}>
                  <UserPlus aria-hidden className="size-6 shrink-0" />
                  {nav(signup.key)}
                </Link>
                <Link href={login.href} prefetch={false} className={buttonVariants({ variant: "secondary", size: "lg" })}>
                  <LogIn aria-hidden className="size-6 shrink-0 rtl:rotate-180" />
                  {nav(login.key)}
                </Link>
              </>
            }
            member={
              <Link href="/planter" prefetch={false} className={buttonVariants({ size: "lg" })}>
                <Sprout aria-hidden className="size-6 shrink-0" />
                {t("plant")}
              </Link>
            }
          />
        </div>
      </Card>
    </PageSection>
  );
}
