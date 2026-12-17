import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { SettingsScreen } from "@/components/dashboard/settings-screen";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { listCountryOptions } from "@/services/plantations/reference-lists";
import { getOwnProfile } from "@/services/profile/profile";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "dashboard" });
  return { title: t("settings.title"), description: t("settings.description") };
}

export default async function SettingsPage({ params, searchParams }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/dashboard", locale);
  const [profile, { countries }] = await Promise.all([getOwnProfile(user.id), listCountryOptions(locale)]);
  return (
    <SettingsScreen
      profile={profile}
      countries={countries}
      locale={locale}
      saved={(await searchParams).etat === "enregistre"}
    />
  );
}
