import { Check, Pencil } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { ClientMessages } from "@/components/layout/client-messages";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils/cn";
import { formatDate } from "@/lib/utils/format";
import type { ArticleSummary } from "@/services/admin/content";

import { AdminShell } from "./admin-shell";
import { ArticleForm } from "./article-form";
import { Disclosure, RecordCard, RecordList } from "./list-parts";

export function ArticlesScreen({ articles }: { articles: ArticleSummary[] }) {
  const t = useTranslations("admin.content.articles");
  const locale = useLocale();

  return (
    <AdminShell title={t("title")} current="content" admin>
      <ClientMessages namespaces={["admin"]}>
        <Disclosure summary={t("new")}>
          <ArticleForm />
        </Disclosure>
      </ClientMessages>
      <RecordList empty={t("empty")} count={articles.length} next={null}>
        {articles.map((article) => (
          <RecordCard
            key={article.id}
            title={article.title}
            badges={
              <Badge variant={article.published ? "success" : "info"} icon={article.published ? Check : Pencil}>
                {t(article.published ? "published" : "draft")}
              </Badge>
            }
            lines={[t("updated", { date: formatDate(article.updatedAt, locale) })]}
          >
            <Link
              href={{ pathname: "/admin/contenus/actualites/[id]", params: { id: article.id } }}
              prefetch={false}
              className={cn(buttonVariants({ variant: "secondary" }), "px-4")}
            >
              <Pencil aria-hidden className="size-5 shrink-0" />
              {t("edit")}
            </Link>
            {article.published && (
              <Link href={{ pathname: "/actualites/[slug]", params: { slug: article.slug } }} prefetch={false} className="self-center px-2">
                {t("see")}
              </Link>
            )}
          </RecordCard>
        ))}
      </RecordList>
    </AdminShell>
  );
}
