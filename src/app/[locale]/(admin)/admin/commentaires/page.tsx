import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";

import { CommentsScreen } from "@/components/admin/comments-screen";
import { features } from "@/constants/features";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { commentSearchSchema } from "@/lib/validations/admin-tools";
import { isAdmin } from "@/services/admin/access";
import { listComments } from "@/services/admin/comments";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "admin.comments" });
  return { title: t("title"), description: t("description") };
}

export default async function CommentsPage({ params, searchParams }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/admin", locale);
  if (!features.social) notFound();
  const search = commentSearchSchema.parse(await searchParams);

  return <CommentsScreen page={await listComments(user, search)} state={search.etat} admin={isAdmin(user)} />;
}
