"use client";

import { ArrowRight, Check, CheckCheck, Flag, Heart, Mail, MessageCircle, ShieldAlert, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { unstable_isUnrecognizedActionError as isUnknownAction } from "next/navigation";
import { useState } from "react";

import { ReloadAlert } from "@/components/layout/reload-alert";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { NOTIFICATIONS_CHANGED } from "@/lib/social/notification-kinds";
import { cn } from "@/lib/utils/cn";
import type { ActionResult } from "@/lib/security/action-handler";
import { markAllNotificationsReadAction, markNotificationReadAction } from "@/services/dashboard/actions";
import type { NotificationItem } from "@/services/dashboard/notifications";

import { statusLooks } from "./status";

// Un arbre retiré n'a plus d'état : sa nouvelle a son propre pictogramme.
const looks = {
  ...statusLooks,
  removed: { variant: "error", icon: Trash2, circle: "bg-error-soft text-error-text" },
  comment: { variant: "info", icon: MessageCircle, circle: "bg-primary-soft text-primary" },
  reaction: { variant: "info", icon: Heart, circle: "bg-primary-soft text-primary" },
  reportHandled: { variant: "success", icon: Flag, circle: "bg-success-soft text-success-text" },
  warning: { variant: "warning", icon: ShieldAlert, circle: "bg-accent-soft text-dark" },
  message: { variant: "info", icon: Mail, circle: "bg-primary-soft text-primary" },
} as const;

export type NotificationRow = Omit<NotificationItem, "createdAt"> & {
  /** Date déjà écrite dans la langue de la page. */
  date: string;
};

type NotificationListProps = {
  items: readonly NotificationRow[];
  /** Nombre de notifications non lues, y compris celles que la liste ne montre pas. */
  unread: number;
};

export function NotificationList({ items, unread }: NotificationListProps) {
  const t = useTranslations("dashboard.notifications");
  const common = useTranslations("dashboard");
  // Ce que la personne a lu depuis que la page est affichée.
  const [readIds, setReadIds] = useState<ReadonlySet<string>>(new Set());
  const [allRead, setAllRead] = useState(false);
  const [failure, setFailure] = useState<"failed" | "outdated" | null>(null);

  async function run(call: () => Promise<ActionResult<null>>, done: () => void) {
    setFailure(null);
    try {
      const result = await call();
      if (result.ok) {
        done();
        // La cloche de l'en-tête relit son compte.
        window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
      } else setFailure("failed");
    } catch (error) {
      setFailure(isUnknownAction(error) ? "outdated" : "failed");
    }
  }

  const isRead = (item: NotificationRow) => item.read || allRead || readIds.has(item.id);
  const readHere = items.filter((item) => !item.read && readIds.has(item.id)).length;
  const remaining = allRead ? 0 : Math.max(0, unread - readHere);

  if (items.length === 0) return <p className="text-body text-gray">{t("empty")}</p>;

  return (
    <div className="flex flex-col gap-3">
      {remaining > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-caption text-dark">{t("unread", { count: remaining })}</p>
          <Button
            variant="ghost"
            icon={CheckCheck}
            className="px-3"
            onClick={() => run(() => markAllNotificationsReadAction({}), () => setAllRead(true))}
          >
            {t("markAllRead")}
          </Button>
        </div>
      )}

      {failure === "failed" && <Alert variant="error" title={common("failed")} />}
      {failure === "outdated" && <ReloadAlert title={common("outdated")} action={common("reload")} />}

      <ul className="flex flex-col gap-3">
        {items.map((item) => {
          const { icon: Icon, circle } = looks[item.kind];
          const read = isRead(item);

          return (
            <li
              key={item.id}
              data-read={read}
              className={cn(
                "flex flex-col gap-3 rounded-lg border bg-surface p-4",
                read ? "border-border" : "border-primary shadow-card",
              )}
            >
              <div className="flex items-start gap-3">
                <span aria-hidden className={cn("flex size-12 shrink-0 items-center justify-center rounded-full", circle)}>
                  <Icon className="size-7" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
                  {!read && (
                    <Badge variant="info" icon={looks[item.kind].icon}>
                      {t("new")}
                    </Badge>
                  )}
                  <p className="text-body text-dark">{t(item.kind)}</p>
                  {item.reason && <p className="text-body break-words whitespace-pre-line text-dark">{item.reason}</p>}
                  <p className="text-caption text-gray">{item.date}</p>
                </div>
              </div>
              {(item.plantationId || item.conversationId || !read) && (
                <div className="flex flex-wrap gap-2">
                  {item.conversationId && (
                    <Link
                      href={{ pathname: "/dashboard/messages/[id]", params: { id: item.conversationId } }}
                      prefetch={false}
                      className={cn(buttonVariants({ variant: "secondary" }), "px-4")}
                    >
                      {t("reply")}
                      <ArrowRight aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
                    </Link>
                  )}
                  {item.plantationId && (
                    <Link
                      href={{
                        pathname: item.public ? "/galerie/arbre/[id]" : "/dashboard/plantations/[id]",
                        params: { id: item.plantationId },
                      }}
                      prefetch={false}
                      className={cn(buttonVariants({ variant: "secondary" }), "px-4")}
                    >
                      {t("see")}
                      <ArrowRight aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
                    </Link>
                  )}
                  {!read && (
                    <Button
                      variant="ghost"
                      icon={Check}
                      className="px-3"
                      onClick={() =>
                        run(
                          () => markNotificationReadAction({ id: item.id }),
                          () => setReadIds((ids) => new Set(ids).add(item.id)),
                        )
                      }
                    >
                      {t("markRead")}
                    </Button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
