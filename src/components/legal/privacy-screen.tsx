import { useTranslations } from "next-intl";

import { ContactDetails } from "@/components/contact/contact-details";
import { PRIVACY_UPDATED } from "@/constants/site";

import { LegalPage, type LegalSection } from "./legal-page";

const collected = ["account", "trees", "social", "donations", "shops", "contact", "technical"] as const;
const services = ["vercel", "supabase", "cloudflare", "resend", "saspay", "osm"] as const;

function List({ items }: { items: readonly string[] }) {
  return (
    <ul className="flex list-disc flex-col gap-2 ps-5">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

export function PrivacyScreen() {
  const t = useTranslations("legal.privacy");
  const pages = useTranslations("pages");

  const sections: LegalSection[] = [
    {
      id: "responsable",
      title: t("controllerTitle"),
      body: (
        <>
          <p>{t("controllerText")}</p>
          <ContactDetails />
        </>
      ),
    },
    { id: "collecte", title: t("collectTitle"), body: <List items={collected.map((key) => t(`collect.${key}`))} /> },
    {
      id: "public",
      title: t("publicTitle"),
      body: (
        <>
          <p>{t("publicText")}</p>
          <p>{t("publicShopsText")}</p>
          <p>{t("publicContactText")}</p>
        </>
      ),
    },
    { id: "cookies", title: t("cookiesTitle"), body: <p>{t("cookiesText")}</p> },
    { id: "services", title: t("servicesTitle"), body: <List items={services.map((key) => t(`services.${key}`))} /> },
    {
      id: "duree",
      title: t("durationTitle"),
      body: (
        <>
          <p>{t("durationText")}</p>
          <p>{t("durationShopsText")}</p>
        </>
      ),
    },
    { id: "droits", title: t("rightsTitle"), body: <p>{t("rightsText")}</p> },
  ];

  return <LegalPage title={pages("privacy.title")} sections={sections} updated={PRIVACY_UPDATED} />;
}
