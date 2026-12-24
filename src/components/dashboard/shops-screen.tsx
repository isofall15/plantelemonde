import { Plus, Settings, Store } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { MediaFrame } from "@/components/ui/media-frame";
import { subscriptionPrice } from "@/constants/shops";
import { Link } from "@/i18n/navigation";
import { formatMoney } from "@/lib/payments/money";
import { formatDate } from "@/lib/utils/format";
import type { MyShop } from "@/services/shops/read";

import { DashboardShell } from "./dashboard-shell";
import { ShopStatusBadge } from "./shop-status";

/** « Mes boutiques » : l'état de chacune, et comment en ouvrir une. */
export function ShopsScreen({ shops }: { shops: MyShop[] }) {
  const t = useTranslations("dashboard.shops");
  const locale = useLocale();
  const price = formatMoney(subscriptionPrice.amountMinor, subscriptionPrice.currency, locale);
  const open = (
    <Link href="/dashboard/boutiques/nouvelle" prefetch={false} className={buttonVariants({ size: "lg" })}>
      <Plus aria-hidden className="size-6 shrink-0" />
      {t("open")}
    </Link>
  );

  return (
    <DashboardShell title={t("title")} current="shops">
      {shops.length === 0 ? (
        <Card>
          <EmptyState icon={Store} title={t("empty")} action={open} />
        </Card>
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {shops.map((shop) => (
              <li key={shop.id}>
                <Card className="flex flex-col gap-3 p-4">
                  <div className="flex items-center gap-3">
                    <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-primary-soft text-primary">
                      {shop.logo ? (
                        <MediaFrame src={shop.logo} alt={t("fields.logoAlt")} ratio="1/1" width={64} height={64} fit="contain" />
                      ) : (
                        <Store aria-hidden className="size-8" />
                      )}
                    </span>
                    <div className="flex min-w-0 flex-col gap-1">
                      <h2 className="text-h3 break-words">{shop.name}</h2>
                      <p className="text-caption text-gray break-words">{shop.city}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <ShopStatusBadge state={shop.state} />
                    {shop.paidUntil && (shop.state === "active" || shop.state === "expiring" || shop.state === "expired") && (
                      <p className="text-caption text-gray">
                        {t(shop.state === "expired" ? "ended" : "until", { date: formatDate(shop.paidUntil, locale) })}
                      </p>
                    )}
                  </div>
                  <Link
                    href={{ pathname: "/dashboard/boutiques/[id]", params: { id: shop.id } }}
                    prefetch={false}
                    className={buttonVariants({ variant: "secondary" })}
                  >
                    <Settings aria-hidden className="size-5 shrink-0" />
                    {t("manage")}
                  </Link>
                </Card>
              </li>
            ))}
          </ul>
          {open}
        </>
      )}
      <p className="text-center text-caption text-gray">{t("price", { price })}</p>
    </DashboardShell>
  );
}
