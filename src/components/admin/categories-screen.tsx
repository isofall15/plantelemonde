import { Check, EyeOff } from "lucide-react";
import { useTranslations } from "next-intl";

import { ClientMessages } from "@/components/layout/client-messages";
import { Badge } from "@/components/ui/badge";
import { saveCategoryAction } from "@/services/admin/content-actions";
import type { AdminCategory } from "@/services/admin/content";

import { AdminForm, type Field } from "./admin-form";
import { AdminShell } from "./admin-shell";
import { Disclosure, RecordCard, RecordList } from "./list-parts";

export function CategoriesScreen({ categories }: { categories: AdminCategory[] }) {
  const t = useTranslations("admin.content.categories");
  const fields: Field[] = [
    { name: "nameFr", kind: "text", label: t("fields.nameFr"), required: true, maxLength: 60 },
    { name: "nameEn", kind: "text", label: t("fields.nameEn"), required: true, maxLength: 60 },
    { name: "active", kind: "checkbox", label: t("fields.active") },
  ];

  return (
    <AdminShell title={t("title")} current="content" admin>
      <p className="text-center text-body text-gray">{t("text")}</p>
      <ClientMessages namespaces={["admin"]}>
        <RecordList empty={t("title")} count={categories.length} next={null}>
          {categories.map(({ id, nameFr, nameEn, active }) => (
            <RecordCard
              key={id}
              title={nameFr}
              badges={
                <Badge variant={active ? "success" : "warning"} icon={active ? Check : EyeOff}>
                  {t(active ? "open" : "closed")}
                </Badge>
              }
              lines={[nameEn]}
            >
              <Disclosure summary={t("edit")}>
                <AdminForm
                  fields={fields}
                  initial={{ nameFr, nameEn, active }}
                  fixed={{ id }}
                  action={saveCategoryAction}
                  submitLabel={t("save")}
                  success={t("saved")}
                />
              </Disclosure>
            </RecordCard>
          ))}
        </RecordList>
      </ClientMessages>
    </AdminShell>
  );
}
