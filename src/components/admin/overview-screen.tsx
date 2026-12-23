import {
  ArrowRight,
  Ban,
  Check,
  CircleCheck,
  EyeOff,
  Flag,
  Globe,
  PencilLine,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserCog,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { statusLooks } from "@/components/dashboard/status";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils/cn";
import { formatDate, formatNumber } from "@/lib/utils/format";
import type { ActionKind, AdminOverview, LatestAction } from "@/services/admin/overview";

import { AdminShell } from "./admin-shell";

const tileClasses =
  "flex flex-1 flex-col items-center gap-2 rounded-lg border border-border bg-surface px-1 py-4 text-center text-dark shadow-card";

function TileBody({ icon: Icon, circle, value, label }: { icon: LucideIcon; circle: string; value: number; label: ReactNode }) {
  const locale = useLocale();
  return (
    <>
      <span aria-hidden className={cn("flex size-12 items-center justify-center rounded-full", circle)}>
        <Icon className="size-7" />
      </span>
      <span className="text-h2" data-count>
        {formatNumber(value, locale)}
      </span>
      <span className="max-w-full text-caption break-words hyphens-auto">{label}</span>
    </>
  );
}

function Trees({ counts }: { counts: AdminOverview["trees"] }) {
  const t = useTranslations("admin");

  return (
    <section aria-labelledby="declarations" className="flex flex-col gap-3">
      <h2 id="declarations" className="text-h3">
        {t("overview.trees")}
      </h2>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {(["pending", "flagged", "approved", "rejected"] as const).map((status) => (
          <li key={status} className="flex">
            <Link
              href={{ pathname: "/admin/plantations", query: status === "pending" ? {} : { statut: status } }}
              prefetch={false}
              data-status={status}
              className={cn(tileClasses, "no-underline transition-colors hover:border-primary")}
            >
              <TileBody {...statusLooks[status]} value={counts[status]} label={t(`queue.tabs.${status}`)} />
            </Link>
          </li>
        ))}
      </ul>
      {counts.pending > 0 && (
        <Link href="/admin/plantations" prefetch={false} className={cn(buttonVariants({ size: "lg" }), "min-h-16 px-4")}>
          {t("overview.review")}
          <ArrowRight aria-hidden className="size-6 shrink-0 rtl:rotate-180" />
        </Link>
      )}
    </section>
  );
}

function Community({ users, countries, accounts }: { users: number; countries: number; accounts: boolean }) {
  const t = useTranslations("admin.overview");
  const circle = "bg-primary-soft text-primary";
  const people = <TileBody icon={Users} circle={circle} value={users} label={t("users")} />;

  return (
    <section aria-labelledby="communaute" className="flex flex-col gap-3">
      <h2 id="communaute" className="text-h3">
        {t("community")}
      </h2>
      <ul className="grid grid-cols-2 gap-2">
        <li className="flex" data-tile="users">
          {accounts ? (
            <Link
              href="/admin/utilisateurs"
              prefetch={false}
              className={cn(tileClasses, "no-underline transition-colors hover:border-primary")}
            >
              {people}
            </Link>
          ) : (
            <div className={tileClasses}>{people}</div>
          )}
        </li>
        <li className="flex" data-tile="countries">
          <div className={tileClasses}>
            <TileBody icon={Globe} circle={circle} value={countries} label={t("countries")} />
          </div>
        </li>
      </ul>
    </section>
  );
}

const actionIcons: Record<ActionKind, LucideIcon> = {
  plantation_approve: CircleCheck,
  plantation_reject: statusLooks.rejected.icon,
  plantation_request_correction: PencilLine,
  plantation_flag: Flag,
  plantation_remove: Trash2,
  account_suspend: Ban,
  account_reactivate: UserCheck,
  role_grant: UserCog,
  role_revoke: UserCog,
  report_hidden: EyeOff,
  report_removed: Trash2,
  report_warned: ShieldAlert,
  report_dismissed: Check,
};

function Latest({ actions }: { actions: readonly LatestAction[] }) {
  const t = useTranslations("admin.overview");
  const locale = useLocale();

  return (
    <section aria-labelledby="dernieres-actions" className="flex flex-col gap-3">
      <h2 id="dernieres-actions" className="text-h3">
        {t("latest")}
      </h2>
      {actions.length > 0 ? (
        <Card className="px-4 py-2">
          <ul className="flex flex-col divide-y divide-border">
            {actions.map((action) => {
              const Icon = actionIcons[action.kind];
              return (
                <li key={action.id} className="flex items-center gap-3 py-3">
                  <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                    <Icon className="size-6" />
                  </span>
                  <div className="flex min-w-0 flex-col">
                    <span className="text-body break-words text-dark">
                      {t(`actions.${action.kind}`, { name: action.actor ?? t("someone") })}
                    </span>
                    <time dateTime={action.at} className="text-caption text-gray">
                      {formatDate(action.at, locale, { dateStyle: "medium", timeStyle: "short" })}
                    </time>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : (
        <p className="text-body text-gray">{t("latestEmpty")}</p>
      )}
    </section>
  );
}

type OverviewScreenProps = {
  overview: AdminOverview;
  /** La personne qui regarde gère aussi les comptes. */
  accounts: boolean;
};

/** Le tableau de bord de l'administration. */
export function OverviewScreen({ overview, accounts }: OverviewScreenProps) {
  const pages = useTranslations("pages");

  return (
    <AdminShell current="overview" accounts={accounts} title={pages("admin.title")}>
      <Trees counts={overview.trees} />
      <Community users={overview.users} countries={overview.countries} accounts={accounts} />
      <Latest actions={overview.latest} />
    </AdminShell>
  );
}
