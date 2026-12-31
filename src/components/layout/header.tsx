import { Menu, X } from "lucide-react";
import { useTranslations } from "next-intl";

import { AccountArea } from "@/components/auth/account-area";
import { buttonVariants } from "@/components/ui/button";
import { NotificationBellSlot } from "@/components/plantations/notification-bell-slot";
import { SponsorIcon } from "@/components/ui/sponsor-icon";
import { features } from "@/constants/features";
import { accountNavigation, DONATE_HREF } from "@/constants/navigation";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { listLanguages } from "@/lib/utils/format";
import { cn } from "@/lib/utils/cn";

import { DataSaverSwitch } from "./data-saver-switch";
import { LanguageSwitcher } from "./language-switcher";
import { MainNav } from "./main-nav";
import { MenuLinks } from "./menu-links";
import { MobileMenu } from "./mobile-menu";
import { SiteLogo } from "./site-logo";
import { Wordmark } from "./wordmark";

/**
 * En-tête du site, rendu par le serveur. Ses îlots clients sont le menu mobile, le sélecteur
 * de langue et la place du compte. Le bouton de don reste visible à toutes les tailles.
 */
export function Header() {
  const t = useTranslations("nav");
  const a11y = useTranslations("a11y");
  const account = useTranslations("auth.account");
  const bell = useTranslations("social.bell");

  const [login, signup] = accountNavigation;
  const switcher = (
    <LanguageSwitcher label={a11y("languageSwitcher")} languages={listLanguages(routing.locales)} />
  );

  return (
    <header data-site-chrome className="safe-top sticky top-0 z-40 border-b bg-surface">
      {/* Sous 360 px, la cloche d’une personne connectée ne laisse plus la place : on resserre, sans rien retirer. */}
      <div className="container-page flex min-h-16 items-center gap-2 max-[360px]:gap-1">
        <Link href="/" className="flex min-h-12 min-w-12 items-center gap-2 rounded-md no-underline">
          <SiteLogo variant="header" />
          <span className="text-body font-bold text-dark max-md:sr-only">
            <Wordmark />
          </span>
        </Link>

        <div className="ms-auto flex items-center gap-2 max-[360px]:gap-1">
          <div className="max-lg:hidden">{switcher}</div>
          <AccountArea
            variant="header"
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
            <Link
              href={login.href}
              className={cn(buttonVariants({ variant: "ghost" }), "px-3 max-lg:hidden")}
            >
              {t(login.key)}
            </Link>
            <Link
              href={signup.href}
              className={cn(buttonVariants({ variant: "secondary" }), "px-4 max-lg:hidden")}
            >
              {t(signup.key)}
            </Link>
          </AccountArea>
          {features.social && <NotificationBellSlot labels={{ title: bell("title"), unread: bell("unread") }} />}
          <Link href={DONATE_HREF} className={cn(buttonVariants({ variant: "accent" }), "px-3 max-[360px]:gap-1 max-[360px]:px-2 md:px-4")}>
            <SponsorIcon aria-hidden className="size-5 shrink-0" />
            {t("donate")}
          </Link>
          <MobileMenu
            className="lg:hidden"
            title={a11y("menu")}
            openLabel={a11y("openMenu")}
            closeLabel={a11y("closeMenu")}
            openIcon={<Menu aria-hidden className="size-8" />}
            closeIcon={<X aria-hidden className="size-8" />}
          >
            <MenuLinks>{switcher}</MenuLinks>
            <div className="mt-4">
              <DataSaverSwitch />
            </div>
          </MobileMenu>
        </div>
      </div>
      <MainNav className="max-lg:hidden" />
    </header>
  );
}
