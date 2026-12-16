import { routing } from "@/i18n/routing";
import { listLanguages } from "@/lib/utils/format";

import { LanguageSwitcher } from "./language-switcher";

type ProvisionalPageProps = {
  title: string;
  lines: readonly string[];
  languageSwitcherLabel: string;
};

// Gabarit des pages en attente de leur contenu définitif. Le Prompt 04 place le sélecteur
// de langue dans l'en-tête du site.
export function ProvisionalPage({ title, lines, languageSwitcherLabel }: ProvisionalPageProps) {
  return (
    <main className="container-page flex min-h-dvh flex-col items-center justify-center gap-6 text-center">
      <h1 className="text-h1">{title}</h1>
      {lines.map((line) => (
        <p key={line} className="text-body text-gray">
          {line}
        </p>
      ))}
      <LanguageSwitcher label={languageSwitcherLabel} languages={listLanguages(routing.locales)} />
    </main>
  );
}
