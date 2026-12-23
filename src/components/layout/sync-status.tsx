"use client";

import { CircleAlert, CloudUpload, LogIn, type LucideIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";

import { useLocalTrees } from "@/hooks/use-local-trees";
import type { Locale } from "@/i18n/locales";
import { localizedPath, loginPath } from "@/lib/auth/private-paths";
import { subscribeOutbox, unsentMessageCount } from "@/lib/offline/events";
import type { OutboxItem } from "@/lib/offline/outbox";

type Summary = { icon: LucideIcon; text: string; href: string; action: string };

/** La ligne sous l'en-tête qui dit où en sont les envois gardés sur le téléphone : arbres, messages. */
export function SyncStatus() {
  const t = useTranslations("offline.sync");
  const locale = useLocale() as Locale;
  const trees = useLocalTrees();
  const messages = useSyncExternalStore(subscribeOutbox, unsentMessageCount, () => 0);

  const has = (...statuses: OutboxItem["status"][]) => trees.some((tree) => statuses.includes(tree.status));
  const see = { href: localizedPath("/dashboard/plantations", locale), action: t("see") };

  function summary(): Summary {
    if (has("needsLogin")) {
      const next = localizedPath("/dashboard/plantations", locale);
      return { icon: LogIn, text: t("needsLogin"), href: loginPath(locale, next), action: t("logIn") };
    }
    if (has("rejected", "abandoned")) return { icon: CircleAlert, text: t("problem"), ...see };
    if (has("sending")) return { icon: CloudUpload, text: t("sending"), ...see };
    return { icon: CloudUpload, text: t("pending", { count: trees.length }), ...see };
  }

  // Les arbres passent devant : ils peuvent demander une correction.
  const shown: Summary | null =
    trees.length > 0
      ? summary()
      : messages > 0
        ? {
            icon: CloudUpload,
            text: t("messages", { count: messages }),
            href: localizedPath("/dashboard/messages", locale),
            action: t("see"),
          }
        : null;

  return (
    // La région reste dans la page : un lecteur d'écran annonce ce qui y change.
    <div aria-live="polite" data-sync-status>
      {shown && (
        <p className="flex max-w-none flex-wrap items-center justify-center gap-3 bg-primary-soft px-4 py-2 text-body text-dark">
          {/* Le pictogramme reste à côté du texte, même quand celui-ci passe à la ligne. */}
          <span className="flex items-center gap-3">
            <shown.icon aria-hidden className="size-6 shrink-0 text-primary" />
            {shown.text}
          </span>
          {/* Lien ordinaire : sans réseau, c'est le Service Worker qui répond. */}
          <a href={shown.href} className="inline-flex min-h-12 items-center px-2 text-button text-primary">
            {shown.action}
          </a>
        </p>
      )}
    </div>
  );
}
