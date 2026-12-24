"use client";

import { LogIn } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { buttonVariants } from "@/components/ui/button";
import { getPathname } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales";
import { loginPath } from "@/lib/auth/private-paths";

type Href = Parameters<typeof getPathname>[0]["href"];

/** La page où revenir : la fiche d'un arbre, ou une autre page donnée par son adresse. */
export type LoginInviteProps = ({ plantationId: string; here?: never } | { here: Href; plantationId?: never }) & {
  /** À la place de « Connectez-vous pour réagir, commenter ou signaler. » */
  message?: string;
};

/** Ce qu'un visiteur voit à la place des gestes réservés : de quoi se connecter, puis revenir ici. */
export function LoginInvite({ plantationId, here, message }: LoginInviteProps) {
  const t = useTranslations("social");
  const locale = useLocale() as Locale;
  const back = getPathname({
    href: here ?? { pathname: "/galerie/arbre/[id]", params: { id: plantationId ?? "" } },
    locale,
  });

  return (
    <div className="flex flex-col items-start gap-3 rounded-lg border border-border bg-primary-soft p-4" data-login-invite>
      <p className="text-body text-dark">{message ?? t("loginPrompt")}</p>
      {/* Lien ordinaire : la connexion repart avec une page entière et ses nouveaux cookies. */}
      <a href={loginPath(locale, back)} className={buttonVariants()}>
        <LogIn aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
        {t("login")}
      </a>
    </div>
  );
}
