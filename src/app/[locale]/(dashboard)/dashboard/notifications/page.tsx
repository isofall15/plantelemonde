import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { NotificationsScreen } from "@/components/dashboard/notifications-screen";
import { features } from "@/constants/features";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { socialPageSchema } from "@/lib/validations/social";
import { listNotificationsPage } from "@/services/dashboard/notifications";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "dashboard.notifications" });
  return { title: t("pageTitle"), description: t("description") };
}

export default async function NotificationsPage({ params, searchParams }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/dashboard", locale);
  if (!features.social) notFound();
  const { suite } = socialPageSchema.parse(await searchParams);

  return <NotificationsScreen page={await listNotificationsPage(user.id, suite)} older={suite !== undefined} />;
}
