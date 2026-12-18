import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { LocalTrees } from "@/components/dashboard/local-trees";
import { TreesScreen } from "@/components/dashboard/trees-screen";
import { ClientMessages } from "@/components/layout/client-messages";
import { initLocale } from "@/i18n/server";
import { guardPage } from "@/lib/auth/page-guard";
import { plantationListSearchSchema } from "@/lib/validations/dashboard";
import { listPlantationSummaries } from "@/services/dashboard/plantations";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "dashboard" });
  return { title: t("trees.title"), description: t("trees.description") };
}

export default async function TreesPage({ params, searchParams }: Props) {
  const locale = await initLocale(params);
  const user = await guardPage("/dashboard", locale);
  const query = await searchParams;
  const search = plantationListSearchSchema.parse(query);
  const page = await listPlantationSummaries(user.id, search, locale);
  // Les arbres pas encore envoyés, gardés par ce téléphone : le serveur ne les connaît pas.
  const local = (
    <ClientMessages namespaces={["offline"]}>
      <LocalTrees />
    </ClientMessages>
  );
  return <TreesScreen page={page} search={search} deleted={query.etat === "supprime"} local={local} />;
}
