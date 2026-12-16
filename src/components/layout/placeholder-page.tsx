import {
  ChartColumn,
  Handshake,
  HeartHandshake,
  Images,
  KeyRound,
  LayoutDashboard,
  LockKeyhole,
  LogIn,
  Mail,
  MailCheck,
  Map as MapIcon,
  Scale,
  ShieldCheck,
  Sprout,
  Store,
  UserCog,
  UserPlus,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { features, type Feature } from "@/constants/features";
import { initLocale } from "@/i18n/server";

import { PageIcon } from "./page-icon";
import { ProvisionalPage } from "./provisional-page";

type PlaceholderConfig = {
  icon: LucideIcon;
  /** Faux pour une page de travail : formulaire, carte, compte. */
  scenery: boolean;
  /** La page répond 404 tant que cette fonctionnalité n'est pas activée. */
  feature?: Feature;
};

// Une entrée par page en attente. Sa clé est aussi celle de ses textes, dans `pages`.
export const placeholderPages = {
  plant: { icon: Sprout, scenery: false },
  map: { icon: MapIcon, scenery: false },
  gallery: { icon: Images, scenery: true },
  statistics: { icon: ChartColumn, scenery: true },
  partners: { icon: Handshake, scenery: true },
  contact: { icon: Mail, scenery: true },
  donate: { icon: HeartHandshake, scenery: true },
  marketplace: { icon: Store, scenery: true, feature: "marketplace" },
  shop: { icon: Store, scenery: true, feature: "marketplace" },
  profile: { icon: UserRound, scenery: false },
  login: { icon: LogIn, scenery: false },
  signup: { icon: UserPlus, scenery: false },
  verification: { icon: MailCheck, scenery: false },
  forgotPassword: { icon: KeyRound, scenery: false },
  resetPassword: { icon: LockKeyhole, scenery: false },
  legalNotice: { icon: Scale, scenery: false },
  privacy: { icon: ShieldCheck, scenery: false },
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
  const { icon, scenery, feature }: PlaceholderConfig = placeholderPages[key];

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
    const t = await getTranslations({ locale, namespace: "pages" });
    return { title: t(`${key}.title`), description: t(`${key}.description`) };
  }

  return { Page, generateMetadata };
}
