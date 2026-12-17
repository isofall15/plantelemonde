import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound, redirect } from "next/navigation";

import { ReviseScreen } from "@/components/dashboard/revise-screen";
import { getPathname } from "@/i18n/navigation";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { getRevisablePlantation } from "@/services/dashboard/plantations";
import { getPlanter } from "@/services/plantations/planter";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "dashboard" });
  return { title: t("revise.title"), description: t("revise.description") };
}

export default async function RevisePage({ params }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/dashboard", locale);
  const { id } = await params;

  const found = await getRevisablePlantation(user.id, id, locale);
  if (found.state === "missing") notFound();
  if (found.state === "locked") {
    redirect(getPathname({ href: { pathname: "/dashboard/plantations/[id]", params: { id } }, locale }));
  }

  const { fields, photo, note } = found;
  return <ReviseScreen userId={user.id} planter={await getPlanter(user.id)} revision={{ id, fields, photo, note }} />;
}
