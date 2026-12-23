"use client";

import { Check } from "lucide-react";
import { useLocale } from "next-intl";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

import { buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/locales";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils/cn";
import type { LanguageOption } from "@/lib/utils/format";
import { searchParamsToQuery } from "@/lib/utils/search-params";

type LanguageSwitcherProps = {
  /** Nom accessible du groupe de liens, par exemple « Choisir la langue ». */
  label: string;
  languages: readonly LanguageOption<Locale>[];
};

export function LanguageSwitcher(props: LanguageSwitcherProps) {
  // Les liens du HTML ne sont jamais remplacés : un lien refait au chargement perd l'appui en
  // cours, et rien ne se passe. Or dans une page statique, les paramètres de recherche ne sont
  // connus que du navigateur, et ce qui les lit n'est rendu que par lui. Un composant à part, sans
  // rien à l'écran, les lit donc, et les adresses des liens sont complétées ensuite.
  const [search, setSearch] = useState("");

  return (
    <>
      <LanguageLinks {...props} query={searchParamsToQuery(new URLSearchParams(search))} />
      <Suspense fallback={null}>
        <SearchReader onChange={setSearch} />
      </Suspense>
    </>
  );
}

function SearchReader({ onChange }: { onChange: (search: string) => void }) {
  const search = useSearchParams().toString();
  useEffect(() => {
    onChange(search);
  }, [search, onChange]);
  return null;
}

function LanguageLinks({
  label,
  languages,
  query,
}: LanguageSwitcherProps & { query: Record<string, string | string[]> }) {
  const current = useLocale();
  // Chemin interne (« /a-propos ») quelle que soit la langue : Link le traduit dans la langue visée.
  const pathname = usePathname();
  const params = useParams();

  return (
    <nav aria-label={label}>
      <ul className="flex flex-wrap justify-center gap-1 rounded-full border bg-surface p-1 shadow-card">
        {languages.map((language) => {
          const isCurrent = language.locale === current;
          // Les paramètres de la route courante correspondent toujours à son chemin.
          const href = { pathname, params, query } as Parameters<typeof Link>[0]["href"];

          return (
            <li key={language.locale}>
              <Link
                href={href}
                locale={language.locale}
                hrefLang={language.locale}
                lang={language.locale}
                aria-current={isCurrent ? "true" : undefined}
                className={cn(buttonVariants({ variant: isCurrent ? "primary" : "ghost" }), "rounded-full px-4")}
              >
                {isCurrent && <Check aria-hidden className="size-5 shrink-0" />}
                {language.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
