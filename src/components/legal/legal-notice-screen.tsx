import { useLocale, useTranslations } from "next-intl";

import { ContactDetails } from "@/components/contact/contact-details";
import { contactAddress } from "@/lib/utils/contact";

import { LegalPage, type LegalSection } from "./legal-page";

export function LegalNoticeScreen() {
  const t = useTranslations("legal");
  const pages = useTranslations("pages");
  const locale = useLocale();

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
