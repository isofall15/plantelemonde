import { useTranslations } from "next-intl";

import { ClientMessages } from "@/components/layout/client-messages";
import { Card } from "@/components/ui/card";
import { savePageSectionAction } from "@/services/admin/content-actions";
import type { PageSectionText } from "@/services/admin/content";

import { AdminForm, type Field } from "./admin-form";
import { AdminShell } from "./admin-shell";

const names = { "about.history": "history", "contact.hours": "hours" } as const;

/** Les passages modifiables des pages publiques : du texte structuré, jamais de HTML. */
export function SectionsScreen({ sections }: { sections: PageSectionText[] }) {
  const t = useTranslations("admin.content.pages");
  const fields: Field[] = [
    { name: "bodyFr", kind: "textarea", label: t("fields.bodyFr"), hint: t("fields.hint"), maxLength: 5000, rows: 8 },
    { name: "bodyEn", kind: "textarea", label: t("fields.bodyEn"), maxLength: 5000, rows: 8 },
  ];

  return (
    <AdminShell title={t("title")} current="content" admin>
      <ClientMessages namespaces={["admin"]}>
        {sections.map(({ key, ...body }) => (
          <Card key={key} className="flex flex-col gap-3 p-4" data-section={key}>
            <h2 className="text-h3">{t(`sections.${names[key]}`)}</h2>
            <AdminForm
              fields={fields}
              initial={body}
              fixed={{ key }}
              action={savePageSectionAction}
              submitLabel={t("save")}
              success={t("saved")}
            />
          </Card>
        ))}
      </ClientMessages>
    </AdminShell>
  );
}
