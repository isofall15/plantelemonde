import { House, Images, Map as MapIcon, Sprout, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";

import { BottomNavLinks } from "./bottom-nav-links";

/** Barre de navigation du téléphone : cinq entrées à portée de pouce. */
export function BottomNav() {
  const t = useTranslations("nav");
  const a11y = useTranslations("a11y");

  return (
    <BottomNavLinks
      label={a11y("quickNavigation")}
      items={[
        { href: "/", label: t("home"), icon: <House className="size-7" /> },
        { href: "/carte", label: t("map"), icon: <MapIcon className="size-7" /> },
        { href: "/planter", label: t("plantShort"), icon: <Sprout className="size-8" />, featured: true },
        { href: "/galerie", label: t("gallery"), icon: <Images className="size-7" /> },
        // Une personne connectée est emmenée par le proxy de la connexion à son espace.
        { href: "/connexion", label: t("account"), icon: <UserRound className="size-7" /> },
      ]}
    />
  );
}
