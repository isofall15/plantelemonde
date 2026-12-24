import { CircleAlert, Sprout, TreeDeciduous } from "lucide-react";
import { useTranslations } from "next-intl";

import { ClientMessages } from "@/components/layout/client-messages";
import { ShopForm } from "@/components/marketplace/shop-form";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { ShopFormValues } from "@/lib/validations/shop";
import { Link } from "@/i18n/navigation";
import type { ShopCountry } from "@/services/shops/form";
import type { OpeningConditions } from "@/services/shops/read";

import { DashboardShell } from "./dashboard-shell";

type NewShopScreenProps = {
  conditions: OpeningConditions;
  countries: ShopCountry[];
  initial: ShopFormValues;
};

/** Ouvrir une boutique, ou voir ce qui manque pour le faire. */
export function NewShopScreen({ conditions, countries, initial }: NewShopScreenProps) {
  const t = useTranslations("dashboard.shops");
  const { approvedTree, openShops, maximum } = conditions;
  const full = openShops >= maximum;

  return (
    <DashboardShell title={t("newPageTitle")} current="shops">
      {!approvedTree ? (
        <Card className="flex flex-col items-center gap-4 p-6 text-center">
          <span className="flex size-20 items-center justify-center rounded-full bg-accent-soft text-dark">
            <TreeDeciduous aria-hidden className="size-10" />
          </span>
          <h2 className="text-h3">{t("conditions.title")}</h2>
          <p className="flex items-start gap-2 text-body">
            <CircleAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-accent" />
            {t("conditions.tree")}
          </p>
          <p className="text-caption text-gray">{t("conditions.waiting")}</p>
          <Link href="/planter" prefetch={false} className={buttonVariants({ variant: "accent", size: "lg" })}>
            <Sprout aria-hidden className="size-6 shrink-0" />
            {t("conditions.plant")}
          </Link>
        </Card>
      ) : full ? (
        <Alert variant="warning" title={t("conditions.limit", { max: maximum })} />
      ) : (
        <Card className="flex flex-col gap-4 p-4 md:p-6">
          <p className="text-caption text-gray">{t("conditions.rules", { max: maximum })}</p>
          <ClientMessages namespaces={["dashboard.shops"]}>
            <ShopForm countries={countries} initial={initial} />
          </ClientMessages>
        </Card>
      )}
    </DashboardShell>
  );
}
