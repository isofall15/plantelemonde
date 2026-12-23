import { ArrowRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { ClientMessages } from "@/components/layout/client-messages";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { formatDate } from "@/lib/utils/format";
import type { NotificationPage } from "@/services/dashboard/notifications";

import { DashboardShell } from "./dashboard-shell";
import { NotificationList } from "./notification-list";

type NotificationsScreenProps = {
  page: NotificationPage;
  /** La page montrée n'est pas la première. */
  older: boolean;
};

/** Toutes les nouvelles de la personne, page par page. */
export function NotificationsScreen({ page, older }: NotificationsScreenProps) {
  const t = useTranslations("dashboard.notifications");
  const locale = useLocale();

  return (
    <DashboardShell title={t("pageTitle")}>
      <ClientMessages namespaces={["dashboard"]}>
        <NotificationList
          // Une autre page repart d'un état neuf.
          key={page.items[0]?.id ?? "vide"}
          unread={page.unread}
          items={page.items.map(({ createdAt, ...item }) => ({ ...item, date: formatDate(createdAt, locale) }))}
        />
      </ClientMessages>
      <div className="flex flex-wrap gap-3">
        {older && (
          <Link href="/dashboard/notifications" prefetch={false} className={buttonVariants({ variant: "ghost" })}>
            {t("newest")}
          </Link>
        )}
        {page.nextCursor && (
          <Link
            href={{ pathname: "/dashboard/notifications", query: { suite: page.nextCursor } }}
            prefetch={false}
            className={buttonVariants({ variant: "secondary" })}
            data-older
          >
            {t("older")}
            <ArrowRight aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
          </Link>
        )}
      </div>
    </DashboardShell>
  );
}
