import {
  HeartHandshake,
  LayoutDashboard,
  Store,
  UserCog,
  type LucideIcon,
} from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { features, type Feature } from "@/constants/features";
import type { StaticPagePath } from "@/constants/seo";
import { initLocale } from "@/i18n/server";
import { staticPageMetadata } from "@/lib/seo/metadata";

import { PageIcon } from "./page-icon";
import { ProvisionalPage } from "./provisional-page";

type PlaceholderConfig = {
  icon: LucideIcon;
  /** Faux pour une page de travail : formulaire, carte, compte. */
  scenery: boolean;
  /** La page répond 404 tant que cette fonctionnalité n'est pas activée. */
  feature?: Feature;
  /** Son adresse publique, pour les moteurs de recherche. Absente d'une page privée. */
  path?: StaticPagePath;
};

// Une entrée par page en attente. Sa clé est aussi celle de ses textes, dans `pages`.
export const placeholderPages = {
  donate: { icon: HeartHandshake, scenery: true, path: "/don" },
  marketplace: { icon: Store, scenery: true, feature: "marketplace", path: "/marketplace" },
  shop: { icon: Store, scenery: true, feature: "marketplace", path: "/boutique" },
  dashboard: { icon: LayoutDashboard, scenery: false },
  admin: { icon: UserCog, scenery: false },
} satisfies Record<string, PlaceholderConfig>;

export type PlaceholderKey = keyof typeof placeholderPages;

type RouteProps = { params: Promise<{ locale: string }> };

/**
 * Fabrique la page et les métadonnées d'une route en attente de son contenu.
 * Le fichier de route n'a plus qu'à les exporter.
 */
export function definePlaceholderPage(key: PlaceholderKey) {
  const { icon, scenery, feature, path }: PlaceholderConfig = placeholderPages[key];

  async function Page({ params }: RouteProps) {
    await initLocale(params);
    if (feature && !features[feature]) notFound();

    const t = await getTranslations("pages");
    return (
      <ProvisionalPage
        title={t(`${key}.title`)}
        lead={t("comingSoon")}
        visual={<PageIcon icon={icon} />}
        scenery={scenery}
      />
    );
  }

  async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
    const locale = await initLocale(params);
    if (path) return staticPageMetadata(locale, path);
    const t = await getTranslations({ locale, namespace: "pages" });
    return { title: t(`${key}.title`), description: t(`${key}.description`) };
  }

  return { Page, generateMetadata };
}
