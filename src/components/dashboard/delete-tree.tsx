"use client";

import { Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useRouter } from "@/i18n/navigation";

/** Supprimer un arbre qui n'est pas approuvé, après confirmation. */
export function DeleteTree({ id }: { id: string }) {
  const t = useTranslations("dashboard");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function remove() {
    setBusy(true);
    setFailed(false);
    try {
      const response = await fetch(`/api/plantations/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (response.ok) {
        // Le bouton reste bloqué jusqu'à ce que la liste s'affiche. « Retour » ne doit pas
        // ramener sur la fiche d'un arbre qui n'existe plus.
        router.replace({ pathname: "/dashboard/plantations", query: { etat: "supprime" } });
        return;
      }
    } catch {
      // Pas de réseau : même message.
    }
    setBusy(false);
    setFailed(true);
  }

  return (
    <Modal
      title={t("tree.deleteTitle")}
      description={t("tree.deleteDescription")}
      closeLabel={t("close")}
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        setOpen(next);
        setFailed(false);
      }}
      trigger={
        <Button variant="destructive" size="lg" icon={Trash2} className="px-4">
          {t("tree.delete")}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        {failed && <Alert variant="error" title={t("tree.deleteFailed")} />}
        <Button variant="destructive" size="lg" icon={Trash2} loading={busy} onClick={remove} className="px-4">
          {t("tree.deleteConfirm")}
        </Button>
        <Button variant="secondary" size="lg" disabled={busy} onClick={() => setOpen(false)} className="px-4">
          {t("cancel")}
        </Button>
      </div>
    </Modal>
  );
}
