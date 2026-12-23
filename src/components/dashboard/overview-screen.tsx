import { ArrowRight, ShieldCheck, Sprout, TreeDeciduous } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { ClientMessages } from "@/components/layout/client-messages";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { features } from "@/constants/features";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils/cn";
import { formatDate, formatNumber } from "@/lib/utils/format";
import type { Overview, StatusCounts } from "@/services/dashboard/overview";

import { DashboardShell } from "./dashboard-shell";
import { NotificationList } from "./notification-list";
import { PlantationCard } from "./plantation-card";
import { statusLooks } from "./status";

function Counts({ counts }: { counts: StatusCounts }) {
  const t = useTranslations("dashboard.counts");
  const locale = useLocale();
  // « Signalés » est rare : la case n'apparaît que s'il y en a.
  const shown = (["approved", "pending", "rejected", "flagged"] as const).filter(
    (status) => status !== "flagged" || counts.flagged > 0,
  );

  return (
    <section aria-labelledby="compteurs" className="flex flex-col gap-3">
      <h2 id="compteurs" className="text-h3">
        {t("title")}
      </h2>
      <ul className={cn("grid gap-2", shown.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3")}>
        {shown.map((status) => {
          const { icon: Icon, circle } = statusLooks[status];
          return (
            <li key={status} className="flex">
              <Link
                href={{ pathname: "/dashboard/plantations", query: { statut: status } }}
                prefetch={false}
                data-status={status}
                className="flex flex-1 flex-col items-center gap-2 rounded-lg border border-border bg-surface px-1 py-4 text-center text-dark no-underline shadow-card transition-colors hover:border-primary"
              >
                <span aria-hidden className={cn("flex size-12 items-center justify-center rounded-full", circle)}>
                  <Icon className="size-7" />
                </span>
                <span className="text-h2" data-count>
                  {formatNumber(counts[status], locale)}
                </span>
                <span className="text-caption break-words hyphens-auto">{t(status)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

type OverviewScreenProps = {
  overview: Overview;
  /** Montre l'entrée de l'administration. Elle ne donne aucun droit : chaque page revérifie. */
  staff: boolean;
};

/** La vue d'ensemble de l'espace personnel. */
export function OverviewScreen({ overview, staff }: OverviewScreenProps) {
  const t = useTranslations("dashboard");
  const pages = useTranslations("pages");
  const locale = useLocale();
  const { firstName, counts, latest, notifications } = overview;

  return (
    <DashboardShell
      current="overview"
      title={pages("dashboard.title")}
      lead={firstName ? t("overview.greeting", { name: firstName }) : t("overview.greetingUnnamed")}
    >
      <Link href="/planter" className={cn(buttonVariants({ size: "lg" }), "min-h-20 gap-3 px-4 shadow-card")}>
        <Sprout aria-hidden className="size-10 shrink-0" />
        {t("overview.plant")}
      </Link>

      {staff && (
        <Link href="/admin" prefetch={false} className={cn(buttonVariants({ variant: "secondary", size: "lg" }), "px-4")}>
          <ShieldCheck aria-hidden className="size-6 shrink-0" />
          {t("overview.admin")}
        </Link>
      )}

      <Counts counts={counts} />

      <section aria-labelledby="derniers-arbres" className="flex flex-col gap-3">
        <h2 id="derniers-arbres" className="text-h3">
          {t("overview.latest")}
        </h2>
        {latest.length > 0 ? (
          <>
            <ul className="grid gap-4 sm:grid-cols-2">
              {latest.map((plantation) => (
                <li key={plantation.id} className="flex">
                  <PlantationCard plantation={plantation} />
                </li>
              ))}
            </ul>
            <Link
              href="/dashboard/plantations"
              prefetch={false}
              className={cn(buttonVariants({ variant: "secondary", size: "lg" }), "px-4")}
            >
              {t("overview.all")}
              <ArrowRight aria-hidden className="size-6 shrink-0 rtl:rotate-180" />
            </Link>
          </>
        ) : (
          <Card>
            <EmptyState icon={TreeDeciduous} title={t("overview.emptyTitle")} description={t("overview.emptyDescription")} />
          </Card>
        )}
      </section>

      <section aria-labelledby="nouvelles" className="flex flex-col gap-3">
        <h2 id="nouvelles" className="text-h3">
          {t("notifications.title")}
        </h2>
        <ClientMessages namespaces={["dashboard"]}>
          <NotificationList
            unread={notifications.unread}
            items={notifications.items.map(({ createdAt, ...item }) => ({ ...item, date: formatDate(createdAt, locale) }))}
          />
        </ClientMessages>
        {features.social && (
          <Link href="/dashboard/notifications" prefetch={false} className="inline-flex min-h-12 items-center gap-2 self-start text-button">
            {t("notifications.all")}
            <ArrowRight aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
          </Link>
        )}
      </section>
    </DashboardShell>
  );
}
