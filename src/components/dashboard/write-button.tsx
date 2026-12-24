"use client";

import { LogIn, Mail } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { lazy, Suspense, useState, type ComponentProps } from "react";

import { useAccount, useSignedInHint } from "@/components/auth/use-account";
import { Button, buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/locales";
import { getPathname } from "@/i18n/navigation";
import { loginPath } from "@/lib/auth/private-paths";
import type { Correspondent } from "@/lib/messaging/types";
import { cn } from "@/lib/utils/cn";
import type { StartConversationBody } from "@/lib/validations/messaging";

// La fenêtre n'est téléchargée que si quelqu'un veut écrire.
const NewConversationDialog = lazy(() =>
  import("./new-conversation-dialog").then((module) => ({ default: module.NewConversationDialog })),
);

type WriteButtonProps = {
  /** Ce que la fenêtre montre : le nom et la photo de qui recevra le message. */
  recipient: Pick<Correspondent, "name" | "avatar">;
  /** À qui écrire : une personne, ou le vendeur d'un produit ou d'une boutique. */
  opening: StartConversationBody;
  /** La page où l'on est, pour y revenir après la connexion. */
  here: Parameters<typeof getPathname>[0]["href"];
  /** À la place de « Envoyer un message ». */
  label?: string;
  variant?: ComponentProps<typeof Button>["variant"];
  size?: ComponentProps<typeof Button>["size"];
  className?: string;
};

/** « Envoyer un message » : sur un profil, une boutique ou un produit. Rien sur son propre profil. */
export function WriteButton({ recipient, opening, here, label, variant, size, className }: WriteButtonProps) {
  const t = useTranslations("messaging.new");
  const locale = useLocale() as Locale;
  const signedIn = useSignedInHint();
  const account = useAccount();
  const [asked, setAsked] = useState(false);

  if ("recipient_id" in opening && account?.id === opening.recipient_id) return null;

  return (
    <div className={cn("flex flex-col items-center gap-3 md:items-start", className)}>
      <Button
        icon={Mail}
        variant={variant}
        size={size}
        disabled={signedIn === null}
        onClick={() => setAsked(true)}
        data-write
        className={className ? "w-full" : undefined}
      >
        {label ?? t("button")}
      </Button>
      {asked && signedIn === false && (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-border bg-primary-soft p-4" data-login-invite>
          <p className="text-body text-dark">{t("loginPrompt")}</p>
          {/* Lien ordinaire : la connexion repart avec une page entière et ses nouveaux cookies. */}
          <a href={loginPath(locale, getPathname({ href: here, locale }))} className={buttonVariants()}>
            <LogIn aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
            {t("login")}
          </a>
        </div>
      )}
      {asked && signedIn && (
        <Suspense fallback={null}>
          <NewConversationDialog
            recipient={recipient}
            opening={opening}
            userId={account?.id ?? null}
            onClose={() => setAsked(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
