"use client";

import { Lock } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useRouter } from "@/i18n/navigation";
import { socialRequest as apiRequest } from "@/lib/social/client";

/** Fermer définitivement une boutique, après confirmation. */
export function CloseShop({ shopId }: { shopId: string }) {
  const t = useTranslations("dashboard.shops.close");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function close() {
    setBusy(true);
    setFailed(false);
    const result = await apiRequest(`/api/shops/${shopId}/close`, { method: "POST", body: {} });
    setBusy(false);
    if (!result.ok) return setFailed(true);
    setOpen(false);
    router.refresh();
  }

  return (
    <Modal
      title={t("title")}
      description={t("description")}
      closeLabel={t("closeDialog")}
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        setOpen(next);
        setFailed(false);
      }}
      trigger={
        <Button variant="destructive" size="lg" icon={Lock} className="px-4">
          {t("button")}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        {failed && <Alert variant="error" title={t("failed")} />}
        <Button variant="destructive" size="lg" icon={Lock} loading={busy} onClick={() => void close()} className="px-4">
          {t("confirm")}
        </Button>
        <Button variant="secondary" size="lg" disabled={busy} onClick={() => setOpen(false)} className="px-4">
          {t("cancel")}
        </Button>
      </div>
    </Modal>
  );
}
