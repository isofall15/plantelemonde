import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import type { StaticPagePath } from "@/constants/seo";
import { initLocale } from "@/i18n/server";
import { staticPageTexts } from "@/lib/seo/metadata";
import { breadcrumbData } from "@/lib/seo/structured-data";
import { pageUrl } from "@/lib/seo/urls";

import { JsonLd } from "./json-ld";

type Props = { children: ReactNode; params: Promise<{ locale: string }> };

/** Le layout d'une page publique : elle dit aux moteurs de recherche comment on y arrive. */
export function breadcrumbLayout(path: StaticPagePath) {
  return async function BreadcrumbLayout({ children, params }: Props) {
    const locale = await initLocale(params);
    const { title } = await staticPageTexts(locale, path);
    const nav = await getTranslations({ locale, namespace: "nav" });

    return (
      <>
        {children}
        <JsonLd
          data={breadcrumbData([
            { name: nav("home"), url: pageUrl(locale, "/") },
            { name: title, url: pageUrl(locale, path) },
          ])}
        />
      </>
    );
  };
}
