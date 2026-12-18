"use client";

import { LogOut } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { FormError } from "@/components/auth/form-error";
import { useSubmission } from "@/components/auth/use-submission";
import { UnsentWarning } from "@/components/auth/unsent-warning";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import type { Locale } from "@/i18n/locales";
import { clearLocalData } from "@/lib/auth/local-data";
import { logOutEverywhereAction } from "@/services/auth/actions";

export function LogOutEverywhere() {
  const t = useTranslations("dashboard");
  const locale = useLocale() as Locale;
  const { failure, leaving, submit } = useSubmission();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function logOut() {
    setBusy(true);
    await submit(async () => {
      const result = await logOutEverywhereAction({ locale });
      if (result.ok) await clearLocalData();
      return result;
    });
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-4">
      <h3 className="text-button">{t("devices.title")}</h3>
      <p className="text-body text-gray">{t("devices.description")}</p>
      <Modal
        title={t("devices.confirmTitle")}
        description={t("devices.confirmDescription")}
        closeLabel={t("close")}
        open={open}
        onOpenChange={setOpen}
        trigger={
          <Button variant="secondary" size="lg" icon={LogOut} className="w-full px-4">
            {t("devices.button")}
          </Button>
        }
      >
        <div className="flex flex-col gap-3">
          <FormError failure={failure} />
          <UnsentWarning />
          <Button size="lg" icon={LogOut} loading={busy || leaving} onClick={logOut} className="px-4">
            {t("devices.confirm")}
          </Button>
          <Button variant="secondary" size="lg" disabled={busy || leaving} onClick={() => setOpen(false)} className="px-4">
            {t("cancel")}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
