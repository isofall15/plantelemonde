import { useTranslations } from "next-intl";

import type { ArticleInput } from "@/lib/validations/admin-tools";
import { saveArticleAction } from "@/services/admin/content-actions";

import { AdminForm, type Field } from "./admin-form";

const empty = {
  slug: "",
  titleFr: "",
  titleEn: "",
  summaryFr: "",
  summaryEn: "",
  bodyFr: "",
  bodyEn: "",
  status: "draft",
} as const;

/** La saisie d'un article : du texte structuré, jamais de HTML. */
export function ArticleForm({ article }: { article?: ArticleInput | undefined }) {
  const t = useTranslations("admin.content.articles");
  const fields: Field[] = [
    { name: "titleFr", kind: "text", label: t("fields.titleFr"), required: true, maxLength: 150 },
    { name: "slug", kind: "text", label: t("fields.slug"), hint: t("fields.slugHint"), required: true, maxLength: 80 },
    { name: "summaryFr", kind: "textarea", label: t("fields.summaryFr"), required: true, maxLength: 300, rows: 2 },
    { name: "bodyFr", kind: "textarea", label: t("fields.bodyFr"), hint: t("fields.bodyHint"), required: true, maxLength: 20_000, rows: 10 },
    { name: "titleEn", kind: "text", label: t("fields.titleEn"), maxLength: 150 },
    { name: "summaryEn", kind: "textarea", label: t("fields.summaryEn"), maxLength: 300, rows: 2 },
    { name: "bodyEn", kind: "textarea", label: t("fields.bodyEn"), maxLength: 20_000, rows: 10 },
    {
      name: "status",
      kind: "select",
      label: t("fields.status"),
      options: [
        { value: "draft", label: t("draft") },
        { value: "published", label: t("published") },
      ],
    },
  ];
  const { id, ...values } = article ?? { id: undefined, ...empty };

  return (
    <AdminForm
      fields={fields}
      initial={values}
      fixed={id ? { id } : undefined}
      action={saveArticleAction}
      submitLabel={t("save")}
      success={t("saved")}
      after={id ? undefined : "/admin/contenus/actualites"}
      reset={!id}
    />
  );
}
