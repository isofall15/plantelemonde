import { ArrowLeft, ArrowRight, Ban, Check, MapPin, Search, TreeDeciduous, UserRound, UserSearch } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getPathname, Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales";
import { cn } from "@/lib/utils/cn";
import { formatDate } from "@/lib/utils/format";
import type { AccountSearch } from "@/lib/validations/admin";
import type { AccountItem, AccountPage } from "@/services/admin/accounts";

import { AdminShell } from "./admin-shell";

const list = "/admin/utilisateurs";

function Row({ item }: { item: AccountItem }) {
  const t = useTranslations("admin.accounts");
  const locale = useLocale();
  const suspended = item.status === "suspended";

  return (
    <Link
      href={{ pathname: "/admin/utilisateurs/[id]", params: { id: item.id } }}
      prefetch={false}
      data-account={item.id}
      className="flex w-full items-center gap-3 rounded-lg border border-border bg-surface p-3 text-dark no-underline shadow-card transition-colors hover:border-primary"
    >
      <span aria-hidden className="flex size-14 shrink-0 items-center justify-center self-start rounded-full bg-primary-soft text-primary">
        <UserRound className="size-8" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
        <span className="max-w-full text-button break-words">{item.name ?? t("unnamed")}</span>
        {item.country && (
          <span className="flex items-center gap-2 text-caption text-gray">
            <MapPin aria-hidden className="size-5 shrink-0" />
            {item.country}
          </span>
        )}
        <span className="flex items-center gap-2 text-caption text-gray">
          <TreeDeciduous aria-hidden className="size-5 shrink-0" />
          {t("approvedTrees", { count: item.approvedTrees })}
        </span>
        <span className="text-caption text-gray">{t("memberSince", { date: formatDate(item.memberSince, locale) })}</span>
        <Badge variant={suspended ? "error" : "success"} icon={suspended ? Ban : Check}>
          {t(`status.${item.status}`)}
        </Badge>
      </span>
    </Link>
  );
}

// Un formulaire ordinaire, envoyé dans l'adresse : il marche sans JavaScript.
function SearchForm({ search }: { search: AccountSearch }) {
  const t = useTranslations("admin.accounts");
  const locale = useLocale() as Locale;

  return (
    <form
      key={search.q ?? ""}
      role="search"
      action={getPathname({ href: list, locale })}
      method="get"
      className="flex flex-col gap-2"
    >
      <Label htmlFor="recherche-compte">{t("searchLabel")}</Label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input id="recherche-compte" type="search" name="q" defaultValue={search.q ?? ""} maxLength={254} autoComplete="off" />
        <Button type="submit" icon={Search} className="px-6">
          {t("search")}
        </Button>
      </div>
    </form>
  );
}

type AccountsScreenProps = { page: AccountPage; search: AccountSearch };

/** Les comptes, des plus récents aux plus anciens, ou ceux qu'une recherche retrouve. */
export function AccountsScreen({ page, search }: AccountsScreenProps) {
  const t = useTranslations("admin.accounts");
  const query = search.q ? { q: search.q } : {};

  return (
    <AdminShell current="accounts" accounts title={t("title")}>
      <SearchForm search={search} />

      {page.items.length > 0 ? (
        <>
          <h2 className="sr-only">{t("list")}</h2>
          <ul className="flex flex-col gap-3">
            {page.items.map((item) => (
              <li key={item.id} className="flex">
                <Row item={item} />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <Card>
          <EmptyState icon={UserSearch} title={t("emptyTitle")} description={t("emptyDescription")} />
        </Card>
      )}

      <div className="flex flex-col gap-3 empty:hidden">
        {page.nextCursor && (
          <Link
            href={{ pathname: list, query: { ...query, suite: page.nextCursor } }}
            prefetch={false}
            rel="nofollow"
            className={cn(buttonVariants({ size: "lg" }), "px-4")}
          >
            {t("next")}
            <ArrowRight aria-hidden className="size-6 shrink-0 rtl:rotate-180" />
          </Link>
        )}
        {search.suite && (
          <Link href={{ pathname: list, query }} prefetch={false} className={cn(buttonVariants({ variant: "secondary", size: "lg" }), "px-4")}>
            <ArrowLeft aria-hidden className="size-6 shrink-0 rtl:rotate-180" />
            {t("first")}
          </Link>
        )}
        {search.q && (
          <Link href={list} prefetch={false} className={cn(buttonVariants({ variant: "secondary", size: "lg" }), "px-4")}>
            {t("clear")}
          </Link>
        )}
      </div>
    </AdminShell>
  );
}
