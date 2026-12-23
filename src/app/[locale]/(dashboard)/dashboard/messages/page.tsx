import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { MessagesScreen } from "@/components/dashboard/messages-screen";
import { features } from "@/constants/features";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { messagingPageSchema } from "@/lib/validations/messaging";
import { listConversations } from "@/services/messaging/conversations";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "messaging" });
  return { title: t("title"), description: t("description") };
}

export default async function MessagesPage({ params, searchParams }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/dashboard", locale);
  if (!features.messaging) notFound();
  const archived = messagingPageSchema.parse(await searchParams).archives === "1";

  return <MessagesScreen page={await listConversations({ archived })} archived={archived} userId={user.id} />;
}
