import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";

import { SITE_NAME } from "@/constants/site";
import { getDirection } from "@/i18n/locales";
import { routing } from "@/i18n/routing";
import { initLocale } from "@/i18n/server";
import { poppins } from "@/styles/fonts";
import "@/styles/globals.css";

export const metadata: Metadata = {
  title: SITE_NAME,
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
        {/* Aucun message envoyé au navigateur par défaut : voir ClientMessages. */}
        <NextIntlClientProvider messages={null}>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
