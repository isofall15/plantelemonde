import { ArrowRight, FlagOff, Mail, MessageCircle, Sprout, TreeDeciduous, User } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { ClientMessages } from "@/components/layout/client-messages";
import { reportReasonIcons } from "@/components/plantations/report-reason-icons";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { MediaFrame } from "@/components/ui/media-frame";
import { reportActions, type ReportAction } from "@/constants/social";
import { Link } from "@/i18n/navigation";
import { formatDate } from "@/lib/utils/format";
import type { Page } from "@/services/admin/list";
import type { HandledReport, ReportGroup, ReportQueue, ReportedContent } from "@/services/admin/reports";

import { AdminShell } from "./admin-shell";
import { FilterTabs, RecordCard, RecordList } from "./list-parts";
import { ReportActions } from "./report-actions";

const typeIcons = {
  comment: MessageCircle,
  plantation: TreeDeciduous,
  profile: User,
  message: Mail,
  product: Sprout,
} as const;

/** Les décisions qui ont un sens : rien à masquer sur un compte, ni sur un contenu disparu. */
function actionsFor(content: ReportedContent | null): ReportAction[] {
  if (!content) return ["dismissed"];
  if (content.type === "profile") return ["warned", "dismissed"];
  return [...reportActions];
}

function Content({ group, admin }: { group: ReportGroup; admin: boolean }) {
  const t = useTranslations("admin.reports");
  const { content } = group;
  if (!content) return <p className="text-body text-gray">{t("gone")}</p>;

  const name = (value: string) => value || t("nobody");

  if (content.type === "comment") {
    return (
      <div className="flex flex-col gap-2">
        <blockquote className="border-s-4 border-border ps-3 text-body break-words whitespace-pre-line">
          {content.text}
        </blockquote>
        <p className="text-caption text-gray">{t("by", { name: name(content.author.name) })}</p>
        {!content.visible && <p className="text-caption text-gray">{t("hidden")}</p>}
        <Link href={{ pathname: "/galerie/arbre/[id]", params: { id: content.plantationId } }} prefetch={false}>
          {t("see")}
        </Link>
      </div>
    );
  }

  if (content.type === "message") {
    return (
      <div className="flex flex-col gap-2">
        <blockquote className="border-s-4 border-border ps-3 text-body break-words whitespace-pre-line">
          {content.text ?? t("unreadable")}
        </blockquote>
        <p className="text-caption text-gray">{t("by", { name: name(content.author.name) })}</p>
        <p className="text-caption text-gray">{content.visible ? t("messageOnly") : t("hidden")}</p>
      </div>
    );
  }

  if (content.type === "product") {
    return (
      <div className="flex flex-col gap-2">
        {content.photo && (
          <div className="w-40">
            <MediaFrame src={content.photo} alt={content.name} ratio="4/3" width={160} height={120} />
          </div>
        )}
        <p className="text-button break-words">{content.name}</p>
        <p className="text-body break-words whitespace-pre-line">{content.text}</p>
        <p className="text-caption text-gray">{t("seller", { name: content.shop })}</p>
        {content.visible ? (
          <Link href={{ pathname: "/marketplace/[id]", params: { id: group.targetId } }} prefetch={false}>
            {t("see")}
          </Link>
        ) : (
          <p className="text-caption text-gray">{t("hidden")}</p>
        )}
      </div>
    );
  }

  if (content.type === "plantation") {
    return (
      <div className="flex flex-col gap-2">
        {content.photo && (
          <div className="w-40">
            <MediaFrame src={content.photo} alt={content.title} ratio="4/3" width={160} height={120} />
          </div>
        )}
        <p className="text-button break-words">{content.title}</p>
        {content.message && <p className="text-body break-words whitespace-pre-line">{content.message}</p>}
        {content.owner && <p className="text-caption text-gray">{t("owner", { name: name(content.owner.name) })}</p>}
        {!content.published && <p className="text-caption text-gray">{t("hidden")}</p>}
        <Link href={{ pathname: "/admin/plantations/[id]", params: { id: group.targetId } }} prefetch={false}>
          {t("open")}
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-button break-words">{name(content.person.name)}</p>
      {content.bio && <p className="text-body break-words whitespace-pre-line">{content.bio}</p>}
      {!content.active && <p className="text-caption text-gray">{t("hidden")}</p>}
      {admin && (
        // Suspendre un compte se décide sur sa fiche, réservée aux administrateurs.
        <Link href={{ pathname: "/admin/utilisateurs/[id]", params: { id: content.person.id } }} prefetch={false}>
          {t("open")}
        </Link>
      )}
    </div>
  );
}

type ReportsScreenProps = {
  queue: ReportQueue;
  /** La page montrée n'est pas la première. */
  later: boolean;
  /** Administratrice ou administrateur : les fiches des comptes lui sont ouvertes. */
  admin: boolean;
};

const reportsPath = "/admin/signalements" as const;

function Views({ handled }: { handled: boolean }) {
  const t = useTranslations("admin.reports");
  return (
    <FilterTabs
      label={t("title")}
      items={[
        { href: reportsPath, text: t("views.open"), active: !handled },
        { href: { pathname: reportsPath, query: { vue: "traites" } }, text: t("views.handled"), active: handled },
      ]}
    />
  );
}

/** Les signalements traités : la décision, sa date et qui l'a prise. */
export function HandledReportsScreen({ page, admin }: { page: Page<HandledReport>; admin: boolean }) {
  const t = useTranslations("admin.reports");
  const reasons = useTranslations("social.report");
  const locale = useLocale();

  return (
    <AdminShell title={t("title")} current="reports" admin={admin}>
      <Views handled />
      <RecordList
        empty={t("handledEmpty")}
        count={page.items.length}
        next={page.nextCursor ? { pathname: reportsPath, query: { vue: "traites", suite: page.nextCursor } } : null}
      >
        {page.items.map((report) => (
          <RecordCard
            key={report.id}
            title={report.resolution ? t(`resolutions.${report.resolution}`) : t("resolutions.dismissed")}
            badges={
              <Badge variant="info" icon={typeIcons[report.targetType]}>
                {t(`types.${report.targetType}`)}
              </Badge>
            }
            lines={[
              reasons(report.reason),
              [
                t("handledOn", { date: formatDate(report.handledAt, locale) }),
                report.handledBy ? t("handledBy", { name: report.handledBy }) : "",
              ].join(" "),
            ]}
          />
        ))}
      </RecordList>
    </AdminShell>
  );
}

/** La file des signalements à traiter, les plus anciens d'abord. */
export function ReportsScreen({ queue, later, admin }: ReportsScreenProps) {
  const t = useTranslations("admin.reports");
  const reasons = useTranslations("social.report");
  const locale = useLocale();

  return (
    <AdminShell title={t("title")} current="reports" admin={admin}>
      <Views handled={false} />
      {queue.items.length === 0 ? (
        <EmptyState icon={FlagOff} title={t("empty")} />
      ) : (
        <ul className="flex flex-col gap-4">
          {queue.items.map((group) => (
            <li
              key={`${group.targetType}:${group.targetId}`}
              className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-4 shadow-card"
              data-report-group={group.targetType}
            >
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="warning" icon={typeIcons[group.targetType]}>
                  {t(`types.${group.targetType}`)}
                </Badge>
                <p className="text-button">{t("count", { count: group.reports })}</p>
                <p className="text-caption text-gray">{t("since", { date: formatDate(group.firstAt, locale) })}</p>
              </div>
              <ul className="flex flex-wrap gap-2">
                {group.reasons.map((reason) => (
                  <li key={reason}>
                    <Badge variant="info" icon={reportReasonIcons[reason]}>
                      {reasons(reason)}
                    </Badge>
                  </li>
                ))}
              </ul>
              <Content group={group} admin={admin} />
              <ClientMessages namespaces={["admin"]}>
                <ReportActions targetType={group.targetType} targetId={group.targetId} actions={actionsFor(group.content)} />
              </ClientMessages>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-3">
        {later && (
          <Link href="/admin/signalements" prefetch={false} className={buttonVariants({ variant: "ghost" })}>
            {t("first")}
          </Link>
        )}
        {queue.nextCursor && (
          <Link
            href={{ pathname: "/admin/signalements", query: { suite: queue.nextCursor } }}
            prefetch={false}
            className={buttonVariants({ variant: "secondary" })}
          >
            {t("older")}
            <ArrowRight aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
          </Link>
        )}
      </div>
    </AdminShell>
  );
}
