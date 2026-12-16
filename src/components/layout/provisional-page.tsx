import type { ReactNode } from "react";

import { routing } from "@/i18n/routing";
import { listLanguages } from "@/lib/utils/format";

import { LanguageSwitcher } from "./language-switcher";
import { SiteLogo } from "./site-logo";

type ProvisionalPageProps = {
  title: ReactNode;
  /** Phrase mise en avant, sous le titre. */
  lead: string;
  /** Phrase secondaire, sous un filet doré. */
  note?: string;
  languageSwitcherLabel: string;
};

// Gabarit des pages en attente de leur contenu définitif. Le Prompt 04 place le sélecteur
// de langue dans l'en-tête du site.
export function ProvisionalPage({ title, lead, note, languageSwitcherLabel }: ProvisionalPageProps) {
  return (
    <div className="page-ambiance flex min-h-dvh flex-col">
      <header className="flex justify-center px-4 pt-4 md:pt-6">
        <LanguageSwitcher label={languageSwitcherLabel} languages={listLanguages(routing.locales)} />
      </header>
      <main className="container-page flex flex-1 flex-col items-center justify-center py-8 text-center motion-safe:animate-rise">
        <SiteLogo />
        <h1 className="mt-6 text-h1">{title}</h1>
        <p className="mt-3 text-h3 text-primary">{lead}</p>
        {note && (
          <>
            <span aria-hidden className="mt-6 h-1 w-16 rounded-full bg-accent" />
            <p className="mt-6 text-body text-gray">{note}</p>
          </>
        )}
      </main>
      <div aria-hidden className="scenery" />
    </div>
  );
}
