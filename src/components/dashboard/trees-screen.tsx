import { ArrowLeft, ArrowRight, ListFilter, Sprout, TreeDeciduous } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils/cn";
import type { PlantationListSearch } from "@/lib/validations/dashboard";
import { plantationStatuses } from "@/lib/validations/plantation";
import type { PlantationSummaryPage } from "@/services/dashboard/plantations";

import { DashboardShell } from "./dashboard-shell";
import { PlantationCard } from "./plantation-card";
import { statusLooks } from "./status";

const list = "/dashboard/plantations";

function Filters({ current }: { current: PlantationListSearch["statut"] }) {
  const t = useTranslations("dashboard");

  return (
    <nav aria-label={t("trees.filters")}>
      <ul className="flex flex-wrap justify-center gap-2">
        {([undefined, ...plantationStatuses] as const).map((status) => {
          const active = status === current;
          const Icon = status ? statusLooks[status].icon : ListFilter;
          return (
            <li key={status ?? "all"}>
              <Link
                href={{ pathname: list, query: status ? { statut: status } : {} }}
                prefetch={false}
                aria-current={active ? "true" : undefined}
                className={cn(buttonVariants({ variant: active ? "primary" : "secondary" }), "rounded-full px-4")}
              >
                <Icon aria-hidden className="size-5 shrink-0" />
                {status ? t(`counts.${status}`) : t("trees.all")}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Empty({ filtered }: { filtered: boolean }) {
  const t = useTranslations("dashboard");

  return (
    <Card>
      {filtered ? (
        <EmptyState
          icon={TreeDeciduous}
          title={t("trees.emptyFilteredTitle")}
          description={t("trees.emptyFilteredDescription")}
          action={
            <Link href={list} prefetch={false} className={cn(buttonVariants({ variant: "secondary", size: "lg" }), "px-4")}>
              {t("trees.showAll")}
            </Link>
          }
        />
      ) : (
        <EmptyState
          icon={TreeDeciduous}
          title={t("trees.emptyTitle")}
          description={t("trees.emptyDescription")}
          action={
            <Link href="/planter" className={cn(buttonVariants({ size: "lg" }), "px-4")}>
              <Sprout aria-hidden className="size-6 shrink-0" />
              {t("overview.plant")}
            </Link>
          }
        />
      )}
    </Card>
  );
}

type TreesScreenProps = {
  page: PlantationSummaryPage;
  search: PlantationListSearch;
  /** Un arbre vient d'être supprimé. */
  deleted: boolean;
  /** Les arbres que ce téléphone n'a pas encore envoyés. */
  local?: ReactNode;
};

/** « Mes arbres » : la liste, filtrée par état, page par page. */
export function TreesScreen({ page, search, deleted, local }: TreesScreenProps) {
  const t = useTranslations("dashboard.trees");
  const filter = search.statut ? { statut: search.statut } : {};

  return (
    <DashboardShell current="trees" title={t("title")}>
      {deleted && <Alert variant="success" title={t("deleted")} />}
      {local}

      <Filters current={search.statut} />

      {page.items.length > 0 ? (
        <>
          <h2 className="sr-only">{t("list")}</h2>
          <ul className="grid gap-4 sm:grid-cols-2">
            {page.items.map((plantation) => (
              <li key={plantation.id} className="flex">
                <PlantationCard plantation={plantation} />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <Empty filtered={search.statut !== undefined} />
      )}

      {(search.suite || page.nextCursor) && (
        <div className="flex flex-col gap-3">
          {page.nextCursor && (
            <Link
              href={{ pathname: list, query: { ...filter, suite: page.nextCursor } }}
              prefetch={false}
              rel="nofollow"
              className={cn(buttonVariants({ size: "lg" }), "px-4")}
            >
              {t("next")}
              <ArrowRight aria-hidden className="size-6 shrink-0 rtl:rotate-180" />
            </Link>
          )}
          {search.suite && (
            <Link
              href={{ pathname: list, query: filter }}
              prefetch={false}
              className={cn(buttonVariants({ variant: "secondary", size: "lg" }), "px-4")}
            >
              <ArrowLeft aria-hidden className="size-6 shrink-0 rtl:rotate-180" />
              {t("first")}
            </Link>
          )}
        </div>
      )}
    </DashboardShell>
  );
}
