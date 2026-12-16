import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";

import { BottomNav } from "@/components/layout/bottom-nav";
import { ClientMessages } from "@/components/layout/client-messages";
import { Footer } from "@/components/layout/footer";
import { Header } from "@/components/layout/header";
import { NoScriptStyles } from "@/components/layout/no-script-styles";
import { SkipLink } from "@/components/layout/skip-link";
import { SITE_NAME, TITLE_TEMPLATE } from "@/constants/site";
import { getDirection } from "@/i18n/locales";
import { routing } from "@/i18n/routing";
import { initLocale } from "@/i18n/server";
import { poppins } from "@/styles/fonts";
import "@/styles/globals.css";

export const metadata: Metadata = {
  title: { default: SITE_NAME, template: TITLE_TEMPLATE },
};

// Sans `cover`, les zones sûres (encoche, barre d'accueil) valent zéro sur iPhone.
export const viewport: Viewport = {
  viewportFit: "cover",
};

export const dynamicParams = false;

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function RootLayout({ children, params }: LayoutProps<"/[locale]">) {
  const locale = await initLocale(params);

  return (
    <html lang={locale} dir={getDirection(locale)} className={poppins.variable}>
      <body>
        <NoScriptStyles />
        {/* Aucun message envoyé au navigateur par défaut : voir ClientMessages. */}
        <NextIntlClientProvider messages={null}>
          <div className="site-shell">
            <SkipLink />
            <Header />
            {/* error.tsx est un composant client : il lui faut ses textes. */}
            <ClientMessages namespaces={["errors"]}>{children}</ClientMessages>
            <Footer />
            <BottomNav />
          </div>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
