import { useTranslations } from "next-intl";

import { ClientMessages } from "@/components/layout/client-messages";
import { Link } from "@/i18n/navigation";
import type { ArticleInput } from "@/lib/validations/admin-tools";
import { deleteArticleAction } from "@/services/admin/content-actions";

import { ActionButton } from "./action-button";
import { AdminShell } from "./admin-shell";
import { ArticleForm } from "./article-form";

export function ArticleScreen({ article }: { article: ArticleInput & { id: string } }) {
  const t = useTranslations("admin.content.articles");

  return (
    <AdminShell title={article.titleFr} current="content" admin>
      <Link href="/admin/contenus/actualites" prefetch={false} className="self-start">
        {t("back")}
      </Link>
      <ClientMessages namespaces={["admin"]}>
        <ArticleForm article={article} />
        <div className="flex justify-end">
          <ActionButton
            action={deleteArticleAction}
            input={{ id: article.id }}
            label={t("delete")}
            icon="delete"
            title={t("deleteTitle")}
            description={t("deleteDescription")}
            destructive
            reasonLabel={t("reason")}
            after="/admin/contenus/actualites"
          />
        </div>
      </ClientMessages>
    </AdminShell>
  );
}
