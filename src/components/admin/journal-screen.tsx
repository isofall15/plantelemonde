import { ArrowRight, Search, Tag } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { auditActionNames, type AuditAction } from "@/constants/audit";
import type { Locale } from "@/i18n/locales";
import { getPathname, Link } from "@/i18n/navigation";
import { formatDate } from "@/lib/utils/format";
import type { AuditSearch } from "@/lib/validations/admin-tools";
import type { JournalEntry } from "@/services/admin/journal";
import type { Page } from "@/services/admin/list";

import { AdminShell } from "./admin-shell";
import { RecordList } from "./list-parts";

type Underscored<T extends string> = T extends `${infer Head}.${infer Tail}` ? `${Head}_${Underscored<Tail>}` : T;

/** La clé du libellé d'une action : « plantation.approve » se traduit sous `plantation_approve`. */
export const actionLabelKey = (action: AuditAction) => action.replaceAll(".", "_") as Underscored<AuditAction>;

const href = "/admin/journal" as const;

// Un formulaire ordinaire, envoyé dans l'adresse : il marche sans JavaScript.
function Filters({ search }: { search: AuditSearch }) {
  const t = useTranslations("admin.journal");
  const locale = useLocale() as Locale;

  return (
    <form
      key={JSON.stringify(search)}
      role="search"
      action={getPathname({ href, locale })}
      method="get"
      className="grid gap-3 rounded-lg border border-border bg-surface p-4 sm:grid-cols-2"
    >
      <div className="flex flex-col gap-1">
        <Label htmlFor="journal-action">{t("filters.action")}</Label>
        <Select id="journal-action" name="action" defaultValue={search.action ?? ""}>
          <option value="">{t("filters.all")}</option>
          {auditActionNames.map((action) => (
            <option key={action} value={action}>
              {t(`actions.${actionLabelKey(action)}`)}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="journal-actor">{t("filters.actor")}</Label>
        <Input id="journal-actor" type="search" name="acteur" defaultValue={search.acteur ?? ""} maxLength={254} autoComplete="off" />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="journal-from">{t("filters.from")}</Label>
        <Input id="journal-from" type="date" name="depuis" defaultValue={search.depuis ?? ""} />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="journal-to">{t("filters.to")}</Label>
        <Input id="journal-to" type="date" name="jusqua" defaultValue={search.jusqua ?? ""} />
      </div>
      <Button type="submit" icon={Search} className="self-start px-6">
        {t("filters.submit")}
      </Button>
    </form>
  );
}

/** Le journal d'audit : qui a fait quoi, quand. En lecture seule. */
export function JournalScreen({ page, search }: { page: Page<JournalEntry>; search: AuditSearch }) {
  const t = useTranslations("admin.journal");
  const locale = useLocale();
  const query = Object.fromEntries(
    Object.entries(search).filter((entry): entry is [string, string] => entry[0] !== "suite" && typeof entry[1] === "string"),
  );

  return (
    <AdminShell title={t("title")} current="journal" admin wide>
      <Filters search={search} />
      <RecordList empty={t("empty")} count={page.items.length} next={null}>
        {page.items.map((entry) => (
          <li key={entry.id}>
            <Card className="flex flex-col gap-2 p-4" data-action={entry.rawAction}>
              <p className="text-button">{entry.action ? t(`actions.${actionLabelKey(entry.action)}`) : entry.rawAction}</p>
              <div className="flex flex-wrap items-center gap-2">
                {entry.category && <Badge variant="info" icon={Tag}>{t(`categories.${entry.category}`)}</Badge>}
                <span className="text-caption text-gray">
                  {formatDate(entry.at, locale, { dateStyle: "medium", timeStyle: "medium" })}
                </span>
                <span className="text-caption text-gray">{entry.actor ?? t("nobody")}</span>
              </div>
              <dl className="grid gap-x-3 text-caption text-gray sm:grid-cols-[max-content_1fr]">
                <dt>{entry.entity}</dt>
                <dd className="break-all">{entry.entityId}</dd>
                {entry.details.map(([key, value]) => (
                  <div key={key} className="contents">
                    <dt>{key}</dt>
                    <dd className="break-all">{value}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          </li>
        ))}
      </RecordList>
      {page.nextCursor && (
        <Link
          href={{ pathname: href, query: { ...query, suite: page.nextCursor } }}
          prefetch={false}
          rel="nofollow"
          className={`${buttonVariants({ variant: "secondary" })} self-center px-4`}
        >
          {t("older")}
          <ArrowRight aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
        </Link>
      )}
    </AdminShell>
  );
}
