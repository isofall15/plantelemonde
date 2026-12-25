import { ArrowLeft, ArrowRight, CalendarDays, ListFilter, MapPin, TreeDeciduous, TriangleAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { placeOf } from "@/components/dashboard/plantation-card";
import { ClientMessages } from "@/components/layout/client-messages";
import { StatusBadge, statusLooks } from "@/components/dashboard/status";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MediaFrame } from "@/components/ui/media-frame";
import { Select } from "@/components/ui/select";
import { getPathname, Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/locales";
import { cn } from "@/lib/utils/cn";
import { formatDate } from "@/lib/utils/format";
import type { QueueDone, QueueSearch } from "@/lib/validations/admin";
import type { QueueItem, QueuePage } from "@/services/admin/queue";
import type { CountryOption, TreeTypeOption } from "@/services/plantations/reference-lists";

import { AdminShell } from "./admin-shell";
import { ExportButton } from "./export-button";
import { queueQuery } from "./queue-query";

const list = "/admin/plantations";

function Tabs({ search }: { search: QueueSearch }) {
  const t = useTranslations("admin.queue.tabs");

  return (
    <nav aria-label={t("label")}>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {(["pending", "flagged", "approved", "rejected"] as const).map((status) => {
          const active = status === search.statut;
          const Icon = statusLooks[status].icon;
          return (
            <li key={status} className="flex">
              <Link
                href={{ pathname: list, query: queueQuery({ ...search, statut: status }) }}
                prefetch={false}
                aria-current={active ? "true" : undefined}
                className={cn(buttonVariants({ variant: active ? "primary" : "secondary" }), "flex-1 rounded-full px-3")}
              >
                <Icon aria-hidden className="size-5 shrink-0" />
                {t(status)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

type FiltersProps = {
  search: QueueSearch;
  countries: readonly CountryOption[];
  treeTypes: readonly TreeTypeOption[];
};

// Un formulaire ordinaire, envoyé dans l'adresse : il marche sans JavaScript.
function Filters({ search, countries, treeTypes }: FiltersProps) {
  const t = useTranslations("admin.queue.filters");
  const locale = useLocale() as Locale;
  const active = [search.pays, search.arbre, search.verifier, search.depuis, search.jusqua, search.ville, search.planteur].some(
    (value) => value !== undefined,
  );

  return (
    <details open={active} className="rounded-lg border border-border bg-surface shadow-card">
      <summary className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-4 text-button text-primary">
        <ListFilter aria-hidden className="size-6 shrink-0" />
        {t("title")}
      </summary>
      {/* La clé remet les champs à la valeur de l'adresse quand on efface les filtres. */}
      <form
        key={JSON.stringify(search)}
        action={getPathname({ href: list, locale })}
        method="get"
        className="flex flex-col gap-4 border-t border-border p-4"
      >
        {search.statut !== "pending" && <input type="hidden" name="statut" value={search.statut} />}
        {search.planteur && (
          <>
            <input type="hidden" name="planteur" value={search.planteur} />
            <Alert variant="info" title={t("onePlanter")} />
          </>
        )}
        <div className="flex flex-col gap-2">
          <Label htmlFor="filtre-pays">{t("country")}</Label>
          <Select id="filtre-pays" name="pays" defaultValue={search.pays ?? ""}>
            <option value="">{t("anyCountry")}</option>
            {countries.map((country) => (
              <option key={country.code} value={country.code}>
                {country.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="filtre-arbre">{t("tree")}</Label>
          <Select id="filtre-arbre" name="arbre" defaultValue={search.arbre ?? ""}>
            <option value="">{t("anyTree")}</option>
            {treeTypes.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="filtre-ville">{t("city")}</Label>
          <Input id="filtre-ville" type="search" name="ville" defaultValue={search.ville ?? ""} maxLength={100} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="filtre-depuis">{t("from")}</Label>
            <Input id="filtre-depuis" type="date" name="depuis" defaultValue={search.depuis ?? ""} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="filtre-jusqua">{t("to")}</Label>
            <Input id="filtre-jusqua" type="date" name="jusqua" defaultValue={search.jusqua ?? ""} />
          </div>
        </div>
        <label className="flex min-h-12 cursor-pointer items-center gap-3 text-body">
          <input type="checkbox" name="verifier" value="1" defaultChecked={search.verifier === "1"} className="size-7 shrink-0 accent-primary" />
          {t("verify")}
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button type="submit" size="lg" className="px-4 sm:flex-1">
            {t("apply")}
          </Button>
          {active && (
            <Link
              href={{ pathname: list, query: queueQuery({ statut: search.statut }) }}
              prefetch={false}
              className={cn(buttonVariants({ variant: "secondary", size: "lg" }), "px-4 sm:flex-1")}
            >
              {t("clear")}
            </Link>
          )}
        </div>
      </form>
    </details>
  );
}

function Row({ item, search }: { item: QueueItem; search: QueueSearch }) {
  const t = useTranslations("admin.queue");
  const locale = useLocale();

  return (
    <Link
      href={{ pathname: "/admin/plantations/[id]", params: { id: item.id }, query: queueQuery(search) }}
      prefetch={false}
      data-plantation={item.id}
      className="flex w-full items-center gap-3 rounded-lg border border-border bg-surface p-3 text-dark no-underline shadow-card transition-colors hover:border-primary"
    >
      {item.thumbnailUrl ? (
        <MediaFrame
          src={item.thumbnailUrl}
          alt={t("photoAlt", { tree: item.tree })}
          ratio="1/1"
          width={96}
          height={96}
          className="w-24 shrink-0 rounded-md"
        />
      ) : (
        <span aria-hidden className="flex size-24 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary">
          <TreeDeciduous className="size-10" />
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
        <span className="text-button break-words">{item.tree}</span>
        <span className="flex items-center gap-2 text-caption text-gray">
          <MapPin aria-hidden className="size-5 shrink-0" />
          <span className="min-w-0 break-words">{placeOf(item)}</span>
        </span>
        <span className="flex items-center gap-2 text-caption text-gray">
          <CalendarDays aria-hidden className="size-5 shrink-0" />
          {t("declared", { date: formatDate(item.declaredAt, locale) })}
        </span>
        <span className="flex flex-wrap gap-2">
          <StatusBadge status={item.status} />
          {item.needsCheck && (
            <Badge variant="warning" icon={TriangleAlert}>
              {t("needsCheck")}
            </Badge>
          )}
        </span>
      </span>
    </Link>
  );
}

type QueueScreenProps = FiltersProps & {
  page: QueuePage;
  /** La décision qui vient d'être prise, avant le retour à la liste. */
  done: QueueDone | null;
  accounts: boolean;
};

/** La file de modération : par état, filtrée, page par page. */
export function QueueScreen({ page, search, countries, treeTypes, done, accounts }: QueueScreenProps) {
  const t = useTranslations("admin.queue");
  const query = queueQuery(search);

  return (
    <AdminShell current="trees" admin={accounts} title={t("title")}>
      {done && <Alert variant="success" title={t(`done.${done}`)} />}

      <Tabs search={search} />
      <Filters search={search} countries={countries} treeTypes={treeTypes} />
      {accounts && (
        <ClientMessages namespaces={["admin"]}>
          <ExportButton kind="plantations" />
        </ClientMessages>
      )}

      {page.items.length > 0 ? (
        <>
          <h2 className="sr-only">{t("list")}</h2>
          <ul className="flex flex-col gap-3">
            {page.items.map((item) => (
              <li key={item.id} className="flex">
                <Row item={item} search={search} />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <Card>
          <EmptyState icon={TreeDeciduous} title={t("emptyTitle")} description={t("emptyDescription")} />
        </Card>
      )}

      {(search.suite || page.nextCursor) && (
        <div className="flex flex-col gap-3">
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
            <Link
              href={{ pathname: list, query }}
              prefetch={false}
              className={cn(buttonVariants({ variant: "secondary", size: "lg" }), "px-4")}
            >
              <ArrowLeft aria-hidden className="size-6 shrink-0 rtl:rotate-180" />
              {t("first")}
            </Link>
          )}
        </div>
      )}
    </AdminShell>
  );
}
