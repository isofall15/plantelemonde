import { EyeOff, Eye, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { ClientMessages } from "@/components/layout/client-messages";
import { Badge } from "@/components/ui/badge";
import { Link } from "@/i18n/navigation";
import { formatDate } from "@/lib/utils/format";
import type { AdminComment, CommentStatus } from "@/services/admin/comments";
import { deleteCommentAction, moderateCommentAction } from "@/services/admin/content-actions";
import type { Page } from "@/services/admin/list";

import { ActionButton } from "./action-button";
import { AdminShell } from "./admin-shell";
import { FilterTabs, RecordCard, RecordList } from "./list-parts";

const badges = {
  visible: { variant: "success", icon: Eye },
  hidden: { variant: "warning", icon: EyeOff },
  deleted: { variant: "error", icon: Trash2 },
} as const;

type CommentsScreenProps = { page: Page<AdminComment>; state: CommentStatus; admin: boolean };

export function CommentsScreen({ page, state, admin }: CommentsScreenProps) {
  const t = useTranslations("admin.comments");
  const locale = useLocale();
  const href = (etat: CommentStatus, suite?: string) => ({
    pathname: "/admin/commentaires" as const,
    query: { etat, ...(suite ? { suite } : {}) },
  });

  return (
    <AdminShell title={t("title")} current="comments" admin={admin}>
      <FilterTabs
        label={t("title")}
        items={(["visible", "hidden", "deleted"] as const).map((etat) => ({
          href: href(etat),
          text: t(`tabs.${etat}`),
          active: state === etat,
        }))}
      />
      <ClientMessages namespaces={["admin"]}>
        <RecordList empty={t("empty")} count={page.items.length} next={page.nextCursor ? href(state, page.nextCursor) : null}>
          {page.items.map((comment) => (
            <RecordCard
              key={comment.id}
              title={comment.author || t("nobody")}
              badges={
                <Badge variant={badges[comment.status].variant} icon={badges[comment.status].icon}>
                  {t(`tabs.${comment.status}`)}
                </Badge>
              }
              lines={[comment.text, formatDate(comment.createdAt, locale, { dateStyle: "medium", timeStyle: "short" })]}
            >
              <Link
                href={{ pathname: "/galerie/arbre/[id]", params: { id: comment.plantationId } }}
                prefetch={false}
                className="self-center px-2"
              >
                {t("see")}
              </Link>
              {comment.status !== "deleted" && (
                <>
                  <ActionButton
                    action={moderateCommentAction}
                    input={{ id: comment.id, action: comment.status === "hidden" ? "restore" : "hide" }}
                    label={t(comment.status === "hidden" ? "restore" : "hide")}
                    icon={comment.status === "hidden" ? "restore" : "hide"}
                    title={t(comment.status === "hidden" ? "restoreTitle" : "hideTitle")}
                  />
                  <ActionButton
                    action={deleteCommentAction}
                    input={{ id: comment.id }}
                    label={t("delete")}
                    icon="delete"
                    title={t("deleteTitle")}
                    description={t("deleteDescription")}
                    destructive
                    reasonLabel={t("reason")}
                  />
                </>
              )}
            </RecordCard>
          ))}
        </RecordList>
      </ClientMessages>
    </AdminShell>
  );
}
