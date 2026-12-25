"use client";

import { Download } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { ConfirmDialog } from "./confirm-dialog";

export type ExportKindName = "plantations" | "donations" | "subscriptions" | "transactions";

/** Envoie la demande d'export et remet le fichier au navigateur. Rend le code d'un refus. */
async function download(kind: ExportKindName, period: { from: string; to: string }): Promise<string | null> {
  let response: Response;
  try {
    response = await fetch(`/api/admin/exports/${kind}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(period.from ? { from: period.from } : {}),
        ...(period.to ? { to: period.to } : {}),
      }),
    });
  } catch {
    return "NETWORK";
  }
  const body = (await response.json().catch(() => null)) as {
    data?: { filename: string; csv: string };
    error?: { code: string };
  } | null;
  if (!response.ok || !body?.data) return body?.error?.code ?? "INTERNAL";

  const url = URL.createObjectURL(new Blob([body.data.csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = body.data.filename;
  link.click();
  URL.revokeObjectURL(url);
  return null;
}

/** Un export CSV sur une période facultative, confirmé avant de partir. */
export function ExportButton({ kind }: { kind: ExportKindName }) {
  const t = useTranslations("admin.exports");
  const id = useId();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-from`}>{t("from")}</Label>
        <Input id={`${id}-from`} type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-to`}>{t("to")}</Label>
        <Input id={`${id}-to`} type="date" value={to} onChange={(event) => setTo(event.target.value)} />
      </div>
      <Button variant="secondary" icon={Download} onClick={() => setOpen(true)} className="px-4">
        {t("button")}
      </Button>
      {open && (
        <ConfirmDialog
          title={t("title")}
          description={t("description")}
          submitLabel={t("button")}
          icon={Download}
          onSubmit={async () => {
            const code = await download(kind, { from, to });
            if (code === null) setOpen(false);
            return code;
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}
