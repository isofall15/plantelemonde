"use client";

import { LogIn, Mail } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { lazy, Suspense, useState } from "react";

import { useAccount, useSignedInHint } from "@/components/auth/use-account";
import { Button, buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/locales";
import { getPathname } from "@/i18n/navigation";
import { loginPath } from "@/lib/auth/private-paths";
import type { Correspondent } from "@/lib/messaging/types";

// La fenêtre n'est téléchargée que si quelqu'un veut écrire.
const NewConversationDialog = lazy(() =>
  import("./new-conversation-dialog").then((module) => ({ default: module.NewConversationDialog })),
);

/** « Envoyer un message », sur le profil public d'un planteur. Rien pour son propre profil. */
export function WriteButton({ recipient }: { recipient: Correspondent }) {
  const t = useTranslations("messaging.new");
  const locale = useLocale() as Locale;
  const signedIn = useSignedInHint();
  const account = useAccount();
  const [asked, setAsked] = useState(false);

  if (account?.id === recipient.id) return null;
  const here = getPathname({ href: { pathname: "/profil/[id]", params: { id: recipient.id } }, locale });

  return (
    <div className="flex flex-col items-center gap-3 md:items-start">
      <Button icon={Mail} disabled={signedIn === null} onClick={() => setAsked(true)} data-write>
        {t("button")}
      </Button>
      {asked && signedIn === false && (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-border bg-primary-soft p-4">
          <p className="text-body text-dark">{t("loginPrompt")}</p>
          {/* Lien ordinaire : la connexion repart avec une page entière et ses nouveaux cookies. */}
          <a href={loginPath(locale, here)} className={buttonVariants()}>
            <LogIn aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
            {t("login")}
          </a>
        </div>
      )}
      {asked && signedIn && (
        <Suspense fallback={null}>
          <NewConversationDialog
            recipient={recipient}
            userId={account?.id ?? null}
            onClose={() => setAsked(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
