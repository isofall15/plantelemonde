"use client";

import { LogIn } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { buttonVariants } from "@/components/ui/button";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales";
import { loginPath } from "@/lib/auth/private-paths";

/** Ce qu'un visiteur voit à la place des gestes réservés : de quoi se connecter, puis revenir ici. */
export function LoginInvite({ plantationId }: { plantationId: string }) {
  const t = useTranslations("social");
  const locale = useLocale() as Locale;
  const here = getPathname({ href: { pathname: "/galerie/arbre/[id]", params: { id: plantationId } }, locale });

  return (
    <div className="flex flex-col items-start gap-3 rounded-lg border border-border bg-primary-soft p-4" data-login-invite>
      <p className="text-body text-dark">{t("loginPrompt")}</p>
      {/* Lien ordinaire : la connexion repart avec une page entière et ses nouveaux cookies. */}
      <a href={loginPath(locale, here)} className={buttonVariants()}>
        <LogIn aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
        {t("login")}
      </a>
    </div>
  );
}
