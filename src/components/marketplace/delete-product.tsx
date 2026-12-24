"use client";

import { Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useRouter } from "@/i18n/navigation";
import { socialRequest as apiRequest } from "@/lib/social/client";

/** Retirer un produit, après confirmation. */
export function DeleteProduct({ productId, name }: { productId: string; name: string }) {
  const t = useTranslations("dashboard.products.remove");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function remove() {
    setBusy(true);
    setFailed(false);
    const result = await apiRequest(`/api/products/${productId}`, { method: "DELETE" });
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
        <Button variant="destructive" icon={Trash2} className="px-4" data-delete-product>
          {t("button")}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-button break-words">{name}</p>
        {failed && <Alert variant="error" title={t("failed")} />}
        <Button variant="destructive" size="lg" icon={Trash2} loading={busy} onClick={() => void remove()} className="px-4">
          {t("confirm")}
        </Button>
        <Button variant="secondary" size="lg" disabled={busy} onClick={() => setOpen(false)} className="px-4">
          {t("cancel")}
        </Button>
      </div>
    </Modal>
  );
}
