"use client";

import { Check } from "lucide-react";
import { useLocale } from "next-intl";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense } from "react";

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
  // Dans une page statique, les paramètres de recherche ne sont connus que du navigateur.
  // Le repli, présent dans le HTML, mène déjà à la même page dans l'autre langue.
  return (
    <Suspense fallback={<LanguageLinks {...props} />}>
      <LanguageLinksWithQuery {...props} />
    </Suspense>
  );
}

function LanguageLinksWithQuery(props: LanguageSwitcherProps) {
  const searchParams = useSearchParams();
  return <LanguageLinks {...props} query={searchParamsToQuery(searchParams)} />;
}

function LanguageLinks({
  label,
  languages,
  query,
}: LanguageSwitcherProps & { query?: Record<string, string | string[]> }) {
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
