"use client";

import { ImageUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type ChangeEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { useRouter } from "@/i18n/navigation";
import { squareLogo } from "@/lib/utils/avatar-image";
import { cn } from "@/lib/utils/cn";

/** Choisir un logo : il est réduit dans le navigateur, puis contrôlé et ré-encodé par le serveur. */
export function LogoUpload({ partnerId, label }: { partnerId: string; label: string }) {
  const t = useTranslations("admin.content.partners");
  const router = useRouter();
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setState("busy");
    const logo = await squareLogo(file);
    if (!logo) return setState("failed");

    const form = new FormData();
    form.set("data", "{}");
    form.set("logo", logo, logo.type === "image/jpeg" ? "logo.jpg" : "logo.webp");
    try {
      const response = await fetch(`/api/admin/partners/${partnerId}/logo`, { method: "PUT", body: form });
      if (!response.ok) return setState("failed");
    } catch {
      return setState("failed");
    }
    setState("idle");
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-2">
      <label className={cn(buttonVariants({ variant: "secondary" }), "self-start px-4", state === "busy" && "opacity-50")}>
        <ImageUp aria-hidden className="size-6 shrink-0" />
        {label}
        <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={state === "busy"} onChange={choose} />
      </label>
      {state === "failed" && <Alert variant="error" title={t("logoFailed")} />}
    </div>
  );
}
