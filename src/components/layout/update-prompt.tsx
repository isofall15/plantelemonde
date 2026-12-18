"use client";

import { RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Button } from "@/components/ui/button";

/** Le bandeau discret d'une nouvelle version. Rien ne se recharge tant qu'on n'a pas appuyé. */
export function UpdatePrompt({ onApply, onLater }: { onApply: () => void; onLater: () => void }) {
  const t = useTranslations("offline.update");
  const [applying, setApplying] = useState(false);

  return (
    <div role="status" data-update-prompt className="flex flex-wrap items-center justify-center gap-3 bg-accent-soft px-4 py-3">
      <p className="text-button text-dark">{t("title")}</p>
      <Button
        icon={RefreshCw}
        loading={applying}
        onClick={() => {
          setApplying(true);
          onApply();
        }}
      >
        {t("button")}
      </Button>
      <Button variant="ghost" onClick={onLater}>
        {t("later")}
      </Button>
    </div>
  );
}
