import { getTranslations } from "next-intl/server";

import { ProvisionalPage } from "@/components/layout/provisional-page";
import { Wordmark } from "@/components/layout/wordmark";
import { initLocale } from "@/i18n/server";

// Page provisoire : l'accueil définitif est construit au Prompt 15.
export default async function HomePage({ params }: PageProps<"/[locale]">) {
  await initLocale(params);
  const t = await getTranslations("home");
  const a11y = await getTranslations("a11y");

  return (
    <ProvisionalPage
      title={<Wordmark />}
      lead={t("slogan")}
      note={t("signature")}
      languageSwitcherLabel={a11y("languageSwitcher")}
    />
  );
}
