import { getTranslations } from "next-intl/server";

import { ProvisionalPage } from "@/components/layout/provisional-page";
import { initLocale } from "@/i18n/server";

// Page provisoire : la page « À propos » définitive est construite au Prompt 15.
export default async function AboutPage({ params }: PageProps<"/[locale]/a-propos">) {
  await initLocale(params);
  const t = await getTranslations("about");
  const a11y = await getTranslations("a11y");

  return (
    <ProvisionalPage
      title={t("title")}
      lines={[t("comingSoon")]}
      languageSwitcherLabel={a11y("languageSwitcher")}
    />
  );
}
