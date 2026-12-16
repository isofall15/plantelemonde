import { useTranslations } from "next-intl";

import { mainNavigation } from "@/constants/navigation";
import { Link } from "@/i18n/navigation";
import { visibleEntries } from "@/lib/utils/navigation";

/** Navigation de bureau, seconde ligne de l'en-tête. */
export function MainNav({ className }: { className?: string }) {
  const t = useTranslations("nav");
  const a11y = useTranslations("a11y");

  return (
    <div className={className}>
      <nav aria-label={a11y("mainNavigation")} className="border-t">
        <ul className="container-page flex items-center justify-center gap-1">
          {visibleEntries(mainNavigation).map(({ key, href }) => (
            <li key={key}>
              <Link
                href={href}
                className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-full px-3 text-button text-dark no-underline transition-colors hover:bg-primary-soft"
              >
                {t(key)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
