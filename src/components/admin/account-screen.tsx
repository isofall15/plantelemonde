import { ArrowLeft, CalendarDays, Mail, MapPin, MessageSquareText, TreeDeciduous } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { placeOf } from "@/components/dashboard/plantation-card";
import { ClientMessages } from "@/components/layout/client-messages";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Fact } from "@/components/ui/fact";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils/cn";
import { formatDate, formatNumber } from "@/lib/utils/format";
import type { AccountDetails } from "@/services/admin/accounts";

import { AccountControls } from "./account-controls";
import { AdminShell } from "./admin-shell";

/** La fiche d'un compte, pour les administrateurs. */
export function AccountScreen({ account }: { account: AccountDetails }) {
  const t = useTranslations("admin.account");
  const list = useTranslations("admin.accounts");
  const locale = useLocale();
  const place = account.country || account.city ? placeOf({ city: account.city, country: account.country ?? "" }) : null;

  return (
    <AdminShell current="accounts" accounts title={account.name ?? list("unnamed")}>
      <Link href="/admin/utilisateurs" prefetch={false} className={cn(buttonVariants({ variant: "ghost" }), "self-start px-3")}>
        <ArrowLeft aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
        {t("back")}
      </Link>

      {account.self && <Alert variant="info" title={t("self")} />}

      <section aria-labelledby="informations" className="flex flex-col gap-3">
        <h2 id="informations" className="text-h3">
          {t("details")}
        </h2>
        <Card className="px-4 py-2">
          <ul className="flex flex-col divide-y divide-border">
            <Fact icon={Mail} label={t("email")}>
              {account.email ? <bdi>{account.email}</bdi> : t("noEmail")}
            </Fact>
            {place && (
              <Fact icon={MapPin} label={t("place")}>
                {place}
              </Fact>
            )}
            {account.bio && (
              <Fact icon={MessageSquareText} label={t("bio")}>
                {account.bio}
              </Fact>
            )}
            <Fact icon={CalendarDays} label={t("memberSince")}>
              {formatDate(account.memberSince, locale)}
            </Fact>
            <Fact icon={TreeDeciduous} label={t("approvedTrees")}>
              {formatNumber(account.approvedTrees, locale)}
            </Fact>
          </ul>
        </Card>
      </section>

      <ClientMessages namespaces={["admin"]}>
        <AccountControls
          account={{
            id: account.id,
            status: account.status,
            roles: account.roles,
            self: account.self,
            canChangeStatus: account.canChangeStatus,
            manageableRoles: account.manageableRoles,
          }}
        />
      </ClientMessages>
    </AdminShell>
  );
}
