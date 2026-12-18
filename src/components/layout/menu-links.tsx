import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { AccountArea } from "@/components/auth/account-area";
import {
  accountNavigation,
  quickNavigation,
  secondaryNavigation,
} from "@/constants/navigation";
import { Link } from "@/i18n/navigation";
import { visibleEntries } from "@/lib/utils/navigation";

import { navIcons } from "./nav-icons";

type Entry = (typeof quickNavigation | typeof secondaryNavigation | typeof accountNavigation)[number];

function LinkList({ entries, className }: { entries: readonly Entry[]; className?: string }) {
  const t = useTranslations("nav");

  return (
    <ul className={className}>
      {entries.map(({ key, href }) => {
        const Icon = navIcons[key];
        return (
          <li key={key}>
            <Link
              href={href}
              className="flex min-h-12 items-center gap-3 rounded-md px-3 text-button text-dark no-underline transition-colors hover:bg-primary-soft"
            >
              <Icon aria-hidden className="size-6 shrink-0 text-primary" />
              {t(key)}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Contenu du menu hamburger. `children` reçoit le sélecteur de langue. */
export function MenuLinks({ children }: { children: ReactNode }) {
  const a11y = useTranslations("a11y");
  const account = useTranslations("auth.account");

  return (
    <>
      <nav aria-label={a11y("mainNavigation")} className="flex flex-col gap-4">
        {/* Sur téléphone, ces entrées sont déjà dans la barre du bas. */}
        <LinkList entries={quickNavigation} className="border-b pb-4 max-md:hidden" />
        <LinkList entries={visibleEntries(secondaryNavigation)} />
        <AccountArea
          variant="list"
          labels={{
            menu: account("menu"),
            dashboard: account("dashboard"),
            logOut: account("logOut"),
            logOutFailed: account("logOutFailed"),
            unsent: account("unsent"),
            leave: account("leave"),
            stay: account("stay"),
          }}
        >
          <LinkList entries={accountNavigation} className="border-t pt-4" />
        </AccountArea>
      </nav>
      <div className="flex justify-center border-t pt-4">{children}</div>
    </>
  );
}
