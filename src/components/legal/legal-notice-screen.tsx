import { useLocale, useTranslations } from "next-intl";

import { ContactDetails } from "@/components/contact/contact-details";
import { subscriptionPrice } from "@/constants/shops";
import { formatMoney } from "@/lib/payments/money";
import { contactAddress } from "@/lib/utils/contact";

import { LegalPage, type LegalSection } from "./legal-page";

export function LegalNoticeScreen() {
  const t = useTranslations("legal");
  const pages = useTranslations("pages");
  const market = useTranslations("marketplace.list");
  const locale = useLocale();
  const price = formatMoney(subscriptionPrice.amountMinor, subscriptionPrice.currency, locale);

  const sections: LegalSection[] = [
    {
      id: "editeur",
      title: t("notice.publisherTitle"),
      body: (
        <>
          <p>{t("notice.publisherText")}</p>
          <p>{contactAddress(locale)}</p>
        </>
      ),
    },
    { id: "responsable", title: t("notice.directorTitle"), body: <p>{t("notice.directorText")}</p> },
    { id: "immatriculation", title: t("notice.registrationTitle"), body: <p className="text-gray">{t("pending")}</p> },
    { id: "hebergement", title: t("notice.hostingTitle"), body: <p>{t("notice.hostingText")}</p> },
    { id: "contenus", title: t("notice.contentTitle"), body: <p>{t("notice.contentText")}</p> },
    {
      id: "boutiques",
      title: t("notice.marketTitle"),
      body: (
        <>
          <p>{t("notice.marketSellers")}</p>
          <p>{market("rules")}</p>
          <p>{t("notice.marketSales")}</p>
          <p>{t("notice.marketSubscription", { price })}</p>
          <p>{t("notice.marketModeration")}</p>
        </>
      ),
    },
    {
      id: "signalement",
      title: t("notice.reportTitle"),
      body: (
        <>
          <p>{t("notice.reportText")}</p>
          <ContactDetails />
        </>
      ),
    },
    { id: "credits", title: t("notice.creditsTitle"), body: <p>{t("notice.creditsText")}</p> },
  ];

  return <LegalPage title={pages("legalNotice.title")} sections={sections} />;
}
