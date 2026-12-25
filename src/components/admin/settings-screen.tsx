import { useTranslations } from "next-intl";

import { ClientMessages } from "@/components/layout/client-messages";
import { Card } from "@/components/ui/card";
import { dailyPlantationRange, switchSettings, type Settings } from "@/constants/settings";
import { saveSettingAction } from "@/services/admin/content-actions";

import { AdminForm } from "./admin-form";
import { AdminShell } from "./admin-shell";

const labels = {
  "donations.open": "donations_open",
  "shops.open": "shops_open",
  "comments.open": "comments_open",
  "messaging.open": "messaging_open",
} as const;

/** Les réglages sans redéploiement : une liste fermée d'interrupteurs et de limites. */
export function SettingsScreen({ settings }: { settings: Settings }) {
  const t = useTranslations("admin.settings");

  return (
    <AdminShell title={t("title")} current="settings" admin>
      <p className="text-center text-body text-gray">{t("text")}</p>
      <ClientMessages namespaces={["admin"]}>
        {switchSettings.map((key) => (
          <Card key={key} className="p-4" data-setting={key}>
            <AdminForm
              fields={[{ name: "value", kind: "checkbox", label: t(`switches.${labels[key]}`) }]}
              initial={{ value: settings[key] }}
              fixed={{ key }}
              action={saveSettingAction}
              submitLabel={t("save")}
              success={t("saved")}
            />
          </Card>
        ))}
        <Card className="p-4" data-setting="plantations.daily_limit">
          <AdminForm
            fields={[
              {
                name: "value",
                kind: "number",
                label: t("dailyLimit"),
                hint: t("dailyHint", dailyPlantationRange),
                required: true,
              },
            ]}
            initial={{ value: String(settings["plantations.daily_limit"]) }}
            fixed={{ key: "plantations.daily_limit" }}
            action={saveSettingAction}
            submitLabel={t("save")}
            success={t("saved")}
          />
        </Card>
      </ClientMessages>
    </AdminShell>
  );
}
