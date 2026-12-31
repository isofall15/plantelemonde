import { CircleCheck, CircleX, Clock, Receipt, RotateCcw, TriangleAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { SponsorIcon } from "@/components/ui/sponsor-icon";
import { Link } from "@/i18n/navigation";
import { formatMoney } from "@/lib/payments/money";
import type { DonationPage, DonationStatus } from "@/services/payments/read";

import { DashboardShell } from "./dashboard-shell";

const statuses = {
  pending: { variant: "info", icon: Clock },
  succeeded: { variant: "success", icon: CircleCheck },
  failed: { variant: "error", icon: CircleX },
  anomaly: { variant: "warning", icon: TriangleAlert },
  refunded: { variant: "info", icon: RotateCcw },
} as const satisfies Record<DonationStatus, unknown>;

/** « Mes dons » : ce que la personne a donné, et le reçu de chaque don confirmé. */
export function DonationsScreen({ donations, page }: { donations: DonationPage; page: number }) {
  const t = useTranslations("dashboard.donations");
  const locale = useLocale();
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" });
  const give = (
    <Link href="/sponsoring" prefetch={false} className={buttonVariants({ variant: "accent", size: "lg" })}>
      <SponsorIcon aria-hidden className="size-6 shrink-0" />
      {t("give")}
    </Link>
  );

  return (
    <DashboardShell title={t("title")} current="donations">
      {donations.items.length === 0 ? (
        <Card>
          <EmptyState icon={SponsorIcon} title={t("empty")} action={give} />
        </Card>
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {donations.items.map((donation) => {
              const { variant, icon } = statuses[donation.status];
              return (
                <li key={donation.txRef}>
                  <Card className="flex flex-col gap-3 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-h3 text-dark">{formatMoney(donation.amountMinor, donation.currency, locale)}</p>
                      <Badge variant={variant} icon={icon}>
                        {t(`status.${donation.status}`)}
                      </Badge>
                    </div>
                    <p className="text-caption text-gray">{date.format(new Date(donation.createdAt))}</p>
                    {donation.receipt && (
                      <Link
                        href={{ pathname: "/sponsoring/recu", query: { ref: donation.txRef } }}
                        prefetch={false}
                        className={buttonVariants({ variant: "secondary" })}
                      >
                        <Receipt aria-hidden className="size-5 shrink-0" />
                        {t("receipt")}
                      </Link>
                    )}
                  </Card>
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap justify-center gap-3">
            {page > 1 && (
              <Link href={{ pathname: "/dashboard/sponsoring", query: page > 2 ? { page: String(page - 1) } : {} }} prefetch={false} className={buttonVariants({ variant: "ghost" })}>
                {t("newer")}
              </Link>
            )}
            {donations.hasMore && (
              <Link href={{ pathname: "/dashboard/sponsoring", query: { page: String(page + 1) } }} prefetch={false} className={buttonVariants({ variant: "ghost" })}>
                {t("older")}
              </Link>
            )}
          </div>
          {give}
        </>
      )}
    </DashboardShell>
  );
}
