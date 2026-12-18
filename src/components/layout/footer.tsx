import { Mail, MapPin, Phone } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { DONATE_HREF, legalNavigation, mainNavigation } from "@/constants/navigation";
import { CONTACT, SITE_NAME, SOCIAL_LINKS, type SocialLink } from "@/constants/site";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { listLanguages } from "@/lib/utils/format";
import { contactAddress, emailHref, phoneHref } from "@/lib/utils/contact";
import { visibleEntries } from "@/lib/utils/navigation";

import { DataSaverSwitch } from "./data-saver-switch";
import { LanguageSwitcher } from "./language-switcher";

const linkClasses = "inline-flex min-h-12 min-w-12 items-center gap-3 text-surface";
const headingClasses = "text-button";

/** Pied de page. `socialLinks` n'est passé que par les tests : la source est site.ts. */
export function Footer({ socialLinks = SOCIAL_LINKS }: { socialLinks?: readonly SocialLink[] }) {
  const t = useTranslations("footer");
  const nav = useTranslations("nav");
  const home = useTranslations("home");
  const a11y = useTranslations("a11y");
  const locale = useLocale();

  return (
    // Le vert du pied de page est celui du sol du paysage : l'un prolonge l'autre.
    <footer data-site-chrome className="clear-bottom-nav bg-primary-dark text-surface">
      <div data-on-dark className="container-page grid gap-8 py-12 md:grid-cols-2 lg:grid-cols-3">
        <div>
          <p className="text-h3">{SITE_NAME}</p>
          <p className="mt-3 text-body">{home("signature")}</p>
        </div>

        <nav aria-label={a11y("footerNavigation")}>
          <h2 className={headingClasses}>{t("explore")}</h2>
          <ul className="mt-2 grid grid-cols-2 gap-x-4 md:grid-cols-1">
            {visibleEntries(mainNavigation).map(({ key, href }) => (
              <li key={key}>
                <Link href={href} className={linkClasses}>
                  {nav(key)}
                </Link>
              </li>
            ))}
            <li>
              <Link href={DONATE_HREF} className={linkClasses}>
                {nav("donate")}
              </Link>
            </li>
          </ul>
        </nav>

        <div>
          <h2 className={headingClasses}>{t("contact")}</h2>
          <address className="mt-2 not-italic">
            <p className="flex items-start gap-3 py-3 text-body">
              <MapPin aria-hidden className="mt-1 size-5 shrink-0" />
              {contactAddress(locale)}
            </p>
            <ul>
              <li>
                <a href={phoneHref} className={linkClasses}>
                  <Phone aria-hidden className="size-5 shrink-0" />
                  {/* Un numéro se lit de gauche à droite, y compris dans une page en arabe. */}
                  <bdi dir="ltr">{CONTACT.phone}</bdi>
                </a>
              </li>
              <li>
                <a href={emailHref} className={linkClasses}>
                  <Mail aria-hidden className="size-5 shrink-0" />
                  {CONTACT.email}
                </a>
              </li>
            </ul>
          </address>
          {socialLinks.length > 0 && (
            <div className="mt-6">
              <h2 className={headingClasses}>{t("social")}</h2>
              <ul className="mt-2 flex flex-wrap gap-x-6">
                {socialLinks.map(({ name, url }) => (
                  <li key={url}>
                    <a href={url} rel="noopener noreferrer" target="_blank" className={linkClasses}>
                      {name}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      <div className="container-page pb-6">
        <div className="max-w-md">
          <DataSaverSwitch />
        </div>
      </div>

      <div className="border-t border-primary">
        <div className="container-page flex flex-col items-center gap-4 py-4 md:flex-row md:justify-between">
          <nav aria-label={a11y("legalNavigation")} data-on-dark>
            <ul className="flex flex-wrap justify-center gap-x-6 md:justify-start">
              {legalNavigation.map(({ key, href }) => (
                <li key={key}>
                  <Link href={href} className={linkClasses}>
                    {nav(key)}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          {/* Sur grand écran, le sélecteur de langue est dans l'en-tête. Celui-ci fonctionne sans JavaScript. */}
          <div className="lg:hidden">
            <LanguageSwitcher label={a11y("languageSwitcher")} languages={listLanguages(routing.locales)} />
          </div>
        </div>
      </div>
    </footer>
  );
}
