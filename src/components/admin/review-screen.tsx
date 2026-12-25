import {
  ArrowLeft,
  ArrowRight,
  Ban,
  CalendarCheck,
  CalendarDays,
  Crosshair,
  ExternalLink,
  LocateFixed,
  MapPin,
  MessageSquareText,
  NotebookPen,
  Ruler,
  TreeDeciduous,
  UserRound,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { placeOf } from "@/components/dashboard/plantation-card";
import { StatusBadge } from "@/components/dashboard/status";
import { ClientMessages } from "@/components/layout/client-messages";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Fact } from "@/components/ui/fact";
import { MediaFrame } from "@/components/ui/media-frame";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils/cn";
import { formatDate, formatNumber } from "@/lib/utils/format";
import type { QueueSearch } from "@/lib/validations/admin";
import type { QueueNeighbours } from "@/services/admin/queue";
import type { HistoryEntry, ReviewDetails } from "@/services/admin/review";

import { AdminShell } from "./admin-shell";
import { ControlMap } from "./control-map";
import { queueQuery } from "./queue-query";
import { ReviewActions } from "./review-actions";
import { ReviewKeys } from "./review-keys";

function Neighbour({ id, direction, query }: { id: string | null; direction: "previous" | "next"; query: Record<string, string> }) {
  const t = useTranslations("admin.review");
  if (!id) return null;
  const Icon = direction === "previous" ? ArrowLeft : ArrowRight;
  const icon = <Icon aria-hidden className="size-5 shrink-0 rtl:rotate-180" />;

  return (
    <Link
      href={{ pathname: "/admin/plantations/[id]", params: { id }, query }}
      prefetch={false}
      data-neighbour={direction}
      className={cn(buttonVariants({ variant: "secondary" }), "px-3")}
    >
      {direction === "previous" && icon}
      {t(direction)}
      {direction === "next" && icon}
    </Link>
  );
}

function Photo({ details }: { details: ReviewDetails }) {
  const t = useTranslations("admin.review");
  const { photo } = details;

  if (!photo) {
    return (
      <div className="flex aspect-4/3 w-full flex-col items-center justify-center gap-2 rounded-lg border border-border bg-primary-soft text-primary">
        <TreeDeciduous aria-hidden className="size-20" />
        <p className="text-body">{t("noPhoto")}</p>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      {/* Entière, sans recadrage : ce qui est au bord de la photo compte aussi. */}
      <MediaFrame
        src={photo.mediumUrl}
        alt={t("photoAlt", { tree: details.tree })}
        ratio="4/3"
        width={photo.width}
        height={photo.height}
        fit="contain"
        priority
      />
      <a
        href={photo.mediumUrl}
        target="_blank"
        rel="noopener noreferrer"
        className={cn(buttonVariants({ variant: "ghost" }), "self-start px-3")}
      >
        <ExternalLink aria-hidden className="size-5 shrink-0" />
        {t("openPhoto")}
      </a>
    </div>
  );
}

function Details({ details }: { details: ReviewDetails }) {
  const t = useTranslations("admin.review");
  const locale = useLocale();

  return (
    <section aria-labelledby="informations" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id="informations" className="text-h3">
          {t("details")}
        </h2>
        <StatusBadge status={details.status} />
      </div>
      {details.reasons.length > 0 && (
        <Alert variant="warning" title={t("reasons.title")}>
          <ul className="flex flex-col gap-1">
            {details.reasons.map((reason) => (
              <li key={reason}>{t(`reasons.${reason}`)}</li>
            ))}
          </ul>
        </Alert>
      )}
      <Card className="px-4 py-2">
        <ul className="flex flex-col divide-y divide-border">
          <Fact icon={CalendarDays} label={t("plantedOn")}>
            {formatDate(details.plantedOn, locale)}
          </Fact>
          <Fact icon={CalendarCheck} label={t("declaredAt")}>
            {formatDate(details.declaredAt, locale)}
          </Fact>
          <Fact icon={MapPin} label={t("place")}>
            {placeOf(details)}
          </Fact>
          {details.message && (
            <Fact icon={MessageSquareText} label={t("message")}>
              {details.message}
            </Fact>
          )}
          {details.moderationNote && (
            <Fact icon={NotebookPen} label={t("note")}>
              {details.moderationNote}
            </Fact>
          )}
        </ul>
      </Card>
    </section>
  );
}

function Position({ position }: { position: ReviewDetails["position"] }) {
  const t = useTranslations("admin.review.position");
  const locale = useLocale();
  const coordinates = [position.latitude, position.longitude].map((value) => value.toFixed(6)).join(", ");

  return (
    <section aria-labelledby="position" className="flex flex-col gap-3">
      <h2 id="position" className="text-h3">
        {t("title")}
      </h2>
      <p className="text-caption text-gray">{t("private")}</p>
      <Card className="px-4 py-2">
        <ul className="flex flex-col divide-y divide-border">
          <Fact icon={Crosshair} label={t("coordinates")}>
            <bdi dir="ltr" data-coordinates>
              {coordinates}
            </bdi>
          </Fact>
          <Fact icon={LocateFixed} label={t("source")}>
            {t(position.source)}
          </Fact>
          {position.accuracyM !== null && (
            <Fact icon={Ruler} label={t("accuracy")}>
              {t("meters", { value: formatNumber(Math.round(position.accuracyM), locale) })}
            </Fact>
          )}
        </ul>
      </Card>
      <ClientMessages namespaces={["admin"]}>
        <ControlMap latitude={position.latitude} longitude={position.longitude} accuracyM={position.accuracyM} />
      </ClientMessages>
    </section>
  );
}

function Planter({ planter, accounts }: { planter: ReviewDetails["planter"]; accounts: boolean }) {
  const t = useTranslations("admin.review.planter");
  const locale = useLocale();

  return (
    <section aria-labelledby="planteur" className="flex flex-col gap-3">
      <h2 id="planteur" className="text-h3">
        {t("title")}
      </h2>
      {planter ? (
        <Card className="flex flex-col items-start gap-3 p-4">
          <div className="flex items-center gap-3">
            <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
              <UserRound className="size-6" />
            </span>
            <div className="flex min-w-0 flex-col">
              <span className="text-button break-words">{planter.name ?? t("unnamed")}</span>
              {planter.city && <span className="text-caption text-gray">{planter.city}</span>}
            </div>
          </div>
          {planter.suspended && (
            <Badge variant="error" icon={Ban}>
              {t("suspended")}
            </Badge>
          )}
          <p className="text-body text-dark">{t("approvedTrees", { count: planter.approvedTrees })}</p>
          <p className="text-caption text-gray">{t("memberSince", { date: formatDate(planter.memberSince, locale) })}</p>
          <Link
            href={{ pathname: "/admin/plantations", query: { statut: "approved", planteur: planter.id } }}
            prefetch={false}
            className={cn(buttonVariants({ variant: "secondary" }), "px-4")}
          >
            {t("trees")}
          </Link>
          {accounts && (
            <Link
              href={{ pathname: "/admin/utilisateurs/[id]", params: { id: planter.id } }}
              prefetch={false}
              className={cn(buttonVariants({ variant: "secondary" }), "px-4")}
            >
              {t("account")}
            </Link>
          )}
        </Card>
      ) : (
        <p className="text-body text-gray">{t("deleted")}</p>
      )}
    </section>
  );
}

function History({ entries }: { entries: readonly HistoryEntry[] }) {
  const t = useTranslations("admin.review.history");
  const statuses = useTranslations("dashboard.status");
  const locale = useLocale();
  const list = new Intl.ListFormat(locale, { type: "conjunction" });

  const author = (entry: HistoryEntry) => {
    if (entry.by !== "staff") return t(entry.by);
    return entry.name ? t("staff", { name: entry.name }) : t("staffUnnamed");
  };

  return (
    <section aria-labelledby="historique" className="flex flex-col gap-3">
      <h2 id="historique" className="text-h3">
        {t("title")}
      </h2>
      {entries.length > 0 ? (
        <Card className="px-4 py-2">
          <ol className="flex flex-col divide-y divide-border">
            {entries.map((entry) => (
              <li key={entry.id} className="flex flex-col gap-1 py-3">
                <span className="text-button break-words">{author(entry)}</span>
                <time dateTime={entry.at} className="text-caption text-gray">
                  {formatDate(entry.at, locale, { dateStyle: "medium", timeStyle: "short" })}
                </time>
                {entry.fields.length > 0 && (
                  <span className="text-body text-dark">
                    {t("changed", { fields: list.format(entry.fields.map((field) => t(`fields.${field}`))) })}
                  </span>
                )}
                {entry.previousStatus && (
                  <span className="text-body text-dark">{t("was", { status: statuses(entry.previousStatus) })}</span>
                )}
              </li>
            ))}
          </ol>
        </Card>
      ) : (
        <p className="text-body text-gray">{t("empty")}</p>
      )}
    </section>
  );
}

type ReviewScreenProps = {
  details: ReviewDetails;
  search: QueueSearch;
  neighbours: QueueNeighbours;
  accounts: boolean;
};

/** La fiche d'une déclaration, avec les décisions à prendre. */
export function ReviewScreen({ details, search, neighbours, accounts }: ReviewScreenProps) {
  const t = useTranslations("admin.review");
  const query = queueQuery(search);

  return (
    <AdminShell current="trees" admin={accounts} wide title={details.tree}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href={{ pathname: "/admin/plantations", query }} prefetch={false} className={cn(buttonVariants({ variant: "ghost" }), "px-3")}>
          <ArrowLeft aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
          {t("back")}
        </Link>
        {(neighbours.previous || neighbours.next) && (
          <nav aria-label={t("neighbours")} className="flex flex-wrap gap-2">
            <Neighbour id={neighbours.previous} direction="previous" query={query} />
            <Neighbour id={neighbours.next} direction="next" query={query} />
          </nav>
        )}
      </div>
      {(neighbours.previous || neighbours.next) && (
        <p className="text-caption text-gray pointer-coarse:hidden">{t("keys")}</p>
      )}

      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <div className="flex min-w-0 flex-col gap-6">
          <Photo details={details} />
          <Position position={details.position} />
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <Details details={details} />
          <Planter planter={details.planter} accounts={accounts} />
          <ClientMessages namespaces={["admin"]}>
            <ReviewKeys previous={neighbours.previous} next={neighbours.next} query={query} />
            {/* La clé : après une modification, l'écran rechargé repart d'un état neuf. */}
            <ReviewActions
              key={details.seenAt}
              id={details.id}
              seenAt={details.seenAt}
              can={details.can}
              own={details.own}
              hasPhoto={details.photo !== null}
              back={query}
            />
          </ClientMessages>
        </div>
      </div>

      <History entries={details.history} />
    </AdminShell>
  );
}
