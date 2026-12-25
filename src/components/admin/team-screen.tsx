import { Check, EyeOff } from "lucide-react";
import { useTranslations } from "next-intl";

import { ClientMessages } from "@/components/layout/client-messages";
import { Badge } from "@/components/ui/badge";
import { deleteTeamMemberAction, saveTeamMemberAction } from "@/services/admin/content-actions";
import type { TeamMember } from "@/services/admin/content";

import { ActionButton } from "./action-button";
import { AdminForm, type Field } from "./admin-form";
import { AdminShell } from "./admin-shell";
import { Disclosure, RecordCard, RecordList } from "./list-parts";

const empty = { name: "", roleFr: "", roleEn: "", bioFr: "", bioEn: "", position: "0", active: true };

export function TeamScreen({ members }: { members: TeamMember[] }) {
  const t = useTranslations("admin.content.team");
  const fields: Field[] = [
    { name: "name", kind: "text", label: t("fields.name"), required: true, maxLength: 120 },
    { name: "roleFr", kind: "text", label: t("fields.roleFr"), required: true, maxLength: 120 },
    { name: "roleEn", kind: "text", label: t("fields.roleEn"), maxLength: 120 },
    { name: "bioFr", kind: "textarea", label: t("fields.bioFr"), maxLength: 400 },
    { name: "bioEn", kind: "textarea", label: t("fields.bioEn"), maxLength: 400 },
    { name: "position", kind: "number", label: t("fields.position"), hint: t("fields.positionHint"), required: true },
    { name: "active", kind: "checkbox", label: t("fields.active") },
  ];

  return (
    <AdminShell title={t("title")} current="content" admin>
      <ClientMessages namespaces={["admin"]}>
        <Disclosure summary={t("add")}>
          <AdminForm fields={fields} initial={empty} action={saveTeamMemberAction} submitLabel={t("save")} success={t("saved")} reset />
        </Disclosure>
        <RecordList empty={t("empty")} count={members.length} next={null}>
          {members.map(({ id, ...member }) => (
            <RecordCard
              key={id}
              title={member.name}
              badges={
                <Badge variant={member.active ? "success" : "warning"} icon={member.active ? Check : EyeOff}>
                  {t(member.active ? "active" : "inactive")}
                </Badge>
              }
              lines={[member.roleFr, member.bioFr]}
            >
              <ActionButton
                action={deleteTeamMemberAction}
                input={{ id }}
                label={t("delete")}
                icon="delete"
                title={t("deleteTitle")}
                destructive
                reasonLabel={t("reason")}
              />
              <Disclosure summary={t("edit")}>
                <AdminForm
                  fields={fields}
                  initial={{ ...member, position: String(member.position) }}
                  fixed={{ id }}
                  action={saveTeamMemberAction}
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
