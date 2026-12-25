import { Check, EyeOff } from "lucide-react";
import { useTranslations } from "next-intl";

import { ClientMessages } from "@/components/layout/client-messages";
import { Badge } from "@/components/ui/badge";
import { partnerCategories } from "@/lib/partners/types";
import { savePartnerAction } from "@/services/admin/content-actions";
import type { AdminPartner } from "@/services/admin/partners";

import { AdminForm, type Field } from "./admin-form";
import { AdminShell } from "./admin-shell";
import { Disclosure, RecordCard, RecordList } from "./list-parts";
import { LogoUpload } from "./logo-upload";

const empty = {
  name: "",
  descriptionFr: "",
  descriptionEn: "",
  category: "ngo",
  website: "",
  position: "0",
  active: true,
};

export function PartnersScreen({ partners }: { partners: AdminPartner[] }) {
  const t = useTranslations("admin.content.partners");
  const fields: Field[] = [
    { name: "name", kind: "text", label: t("fields.name"), required: true, maxLength: 150 },
    {
      name: "category",
      kind: "select",
      label: t("fields.category"),
      options: partnerCategories.map((category) => ({ value: category, label: t(`categories.${category}`) })),
    },
    { name: "descriptionFr", kind: "textarea", label: t("fields.descriptionFr"), required: true, maxLength: 600 },
    { name: "descriptionEn", kind: "textarea", label: t("fields.descriptionEn"), maxLength: 600 },
    { name: "website", kind: "url", label: t("fields.website"), maxLength: 300 },
    { name: "position", kind: "number", label: t("fields.position"), hint: t("fields.positionHint"), required: true },
    { name: "active", kind: "checkbox", label: t("fields.active") },
  ];

  return (
    <AdminShell title={t("title")} current="content" admin>
      <ClientMessages namespaces={["admin"]}>
        <Disclosure summary={t("add")}>
          <AdminForm fields={fields} initial={empty} action={savePartnerAction} submitLabel={t("save")} success={t("saved")} reset />
        </Disclosure>
        <RecordList empty={t("empty")} count={partners.length} next={null}>
          {partners.map(({ id, logo, ...partner }) => (
            <RecordCard
              key={id}
              title={partner.name}
              image={logo}
              badges={
                <Badge variant={partner.active ? "success" : "warning"} icon={partner.active ? Check : EyeOff}>
                  {t(partner.active ? "active" : "inactive")}
                </Badge>
              }
              lines={[t(`categories.${partner.category}`), partner.descriptionFr, partner.website]}
            >
              <LogoUpload partnerId={id} label={t("logo")} />
              <Disclosure summary={t("edit")}>
                <AdminForm
                  fields={fields}
                  initial={{ ...partner, position: String(partner.position) }}
                  fixed={{ id }}
                  action={savePartnerAction}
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
