import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";

import { BottomNav } from "@/components/layout/bottom-nav";
import { ClientMessages } from "@/components/layout/client-messages";
import { Footer } from "@/components/layout/footer";
import { Header } from "@/components/layout/header";
import { NoScriptStyles } from "@/components/layout/no-script-styles";
import { PwaShell } from "@/components/layout/pwa-shell";
import { SkipLink } from "@/components/layout/skip-link";
import { VisitBeacon } from "@/components/layout/visit-beacon";
import { colors } from "@/constants/color-pairs";
import { SHELL_MESSAGES } from "@/constants/offline";
import { openGraphLocales, shareImage, shareImagePath } from "@/constants/seo";
import { SITE_NAME, TITLE_TEMPLATE } from "@/constants/site";
import { defaultLocale, getDirection } from "@/i18n/locales";
import { routing } from "@/i18n/routing";
import { layoutLocale } from "@/i18n/server";
import { siteOrigin } from "@/lib/seo/urls";
import { DATA_SAVER_BOOT_SCRIPT } from "@/lib/utils/data-saver";
import { poppins } from "@/styles/fonts";
import "@/styles/globals.css";

export async function generateMetadata({ params }: LayoutProps<"/[locale]">): Promise<Metadata> {
  const locale = await layoutLocale(params);
  return {
    metadataBase: new URL(siteOrigin()),
    title: { default: SITE_NAME, template: TITLE_TEMPLATE },
    // Aperçu d'un lien partagé, pour les pages qui n'ont pas le leur.
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      locale: openGraphLocales[locale],
      images: [{ url: shareImagePath(locale), ...shareImage }],
    },
    twitter: { card: "summary_large_image" },
    // Un manifeste par langue validée : nom des raccourcis, description et page d'ouverture.
    manifest: locale === defaultLocale ? "/manifest.json" : `/manifest.${locale}.json`,
    icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
    appleWebApp: { capable: true, title: SITE_NAME, statusBarStyle: "default" },
  };
}

// Sans `cover`, les zones sûres (encoche, barre d'accueil) valent zéro sur iPhone.
export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: colors.primary,
};

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function RootLayout({ children, params }: LayoutProps<"/[locale]">) {
  const locale = await layoutLocale(params);

  return (
    // `data-saver` est posé par le script ci-dessous, avant que React ne reprenne la page.
    <html lang={locale} dir={getDirection(locale)} className={poppins.variable} suppressHydrationWarning>
      <head>
        {/* Constante du code, sans aucune donnée extérieure : voir src/lib/utils/data-saver.ts. */}
        {/* eslint-disable-next-line react/no-danger */}
        <script dangerouslySetInnerHTML={{ __html: DATA_SAVER_BOOT_SCRIPT }} />
      </head>
      <body>
        <NoScriptStyles />
        {/* Aucun message envoyé au navigateur par défaut : voir ClientMessages. */}
        <NextIntlClientProvider messages={null}>
          <div className="site-shell">
            <SkipLink />
            <ClientMessages namespaces={["saver"]}>
              <Header />
            </ClientMessages>
            <ClientMessages namespaces={SHELL_MESSAGES}>
              <PwaShell />
            </ClientMessages>
            {/* error.tsx est un composant client : il lui faut ses textes. */}
            <ClientMessages namespaces={["errors"]}>{children}</ClientMessages>
            <ClientMessages namespaces={["saver"]}>
              <Footer />
            </ClientMessages>
            <BottomNav />
            <VisitBeacon />
          </div>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
