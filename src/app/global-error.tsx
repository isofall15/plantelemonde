"use client";

// La dernière page de secours : elle remplace tout, quand le layout des pages a lui-même échoué.
// Elle ne montre aucun détail technique ; l'erreur reste dans les journaux du serveur.

import { Button } from "@/components/ui/button";
import messages from "@/i18n/critical-messages.json";
import { defaultLocale, getDirection } from "@/i18n/locales";
import "@/styles/globals.css";

export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  // La langue vient de l'adresse : ce qui la fournit d'habitude est justement ce qui a échoué. Ces
  // quelques textes sont à part, pour que chaque page ne charge pas toutes les traductions ; un
  // test vérifie qu'ils restent ceux de `errors`.
  const prefix = typeof window === "undefined" ? "" : (window.location.pathname.split("/")[1] ?? "");
  const locale = Object.hasOwn(messages, prefix) ? (prefix as keyof typeof messages) : defaultLocale;
  const t = messages[locale];

  return (
    <html lang={locale} dir={getDirection(locale)}>
      <body>
        <title>{t.title}</title>
        <main className="container-page flex min-h-dvh flex-col items-center justify-center gap-4 text-center">
          <h1>{t.title}</h1>
          <p>{t.description}</p>
          <Button size="lg" onClick={() => retry()}>
            {t.retry}
          </Button>
        </main>
      </body>
    </html>
  );
}
