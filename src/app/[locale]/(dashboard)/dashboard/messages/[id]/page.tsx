import type { Metadata, Viewport } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { ThreadScreen } from "@/components/dashboard/thread-screen";
import { features } from "@/constants/features";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { conversationParamsSchema } from "@/lib/validations/messaging";
import { readContext } from "@/services/messaging/contexts";
import { openThread } from "@/services/messaging/messages";

export const dynamic = "force-dynamic";

// Le clavier du téléphone réduit la page au lieu de la recouvrir : la saisie reste visible.
export const viewport: Viewport = { interactiveWidget: "resizes-content" };

type Props = { params: Promise<{ locale: string; id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "messaging" });
  return { title: t("title"), description: t("description") };
}

export default async function ConversationPage({ params }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/dashboard", locale);
  if (!features.messaging) notFound();
  const parsed = conversationParamsSchema.safeParse({ id: (await params).id });
  if (!parsed.success) notFound();
  const thread = await openThread(user, parsed.data.id);
  if (!thread) notFound();

  return <ThreadScreen thread={thread} userId={user.id} context={await readContext(thread.conversation.id)} />;
}
