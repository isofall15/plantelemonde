import type { Metadata } from "next";

import { SITE_NAME } from "@/constants/site";
import { locales } from "@/i18n/locales";
import "@/styles/globals.css";

export const metadata: Metadata = {
  title: SITE_NAME,
};

export const dynamicParams = false;

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export default async function RootLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;

  return (
    <html lang={locale}>
      <body>{children}</body>
    </html>
  );
}
