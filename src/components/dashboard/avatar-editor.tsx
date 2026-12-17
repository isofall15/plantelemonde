"use client";

import { Camera, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState, type ChangeEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { squareAvatar } from "@/lib/utils/avatar-image";

type Outcome = "saved" | "removed" | "unreadable" | "failed";

const endpoint = "/api/profile/avatar";

function formFor(photo: Blob): FormData {
  const form = new FormData();
  form.set("data", "{}");
  form.set("photo", photo, photo.type === "image/jpeg" ? "photo.jpg" : "photo.webp");
  return form;
}

type AvatarEditorProps = {
  initialUrl: string | null;
  /** Nom de la personne : ses initiales tiennent lieu de photo tant qu'il n'y en a pas. */
  name: string;
};

/** Choisir, remplacer ou retirer sa photo de profil. Chaque geste est enregistré tout de suite. */
export function AvatarEditor({ initialUrl, name }: AvatarEditorProps) {
  const t = useTranslations("dashboard");
  const input = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState(initialUrl);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  async function request(init: RequestInit): Promise<{ url?: unknown } | null | false> {
    try {
      const response = await fetch(endpoint, init);
      if (!response.ok) return false;
      return ((await response.json()) as { data: { url?: unknown } | null }).data;
    } catch {
      return false;
    }
  }

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Vidé, pour que choisir deux fois le même fichier relance bien l'envoi.
    event.target.value = "";
    if (!file) return;

    setBusy(true);
    setOutcome(null);
    const photo = await squareAvatar(file);
    if (!photo) {
      setBusy(false);
      setOutcome("unreadable");
      return;
    }

    const data = await request({ method: "PUT", body: formFor(photo) });
    setBusy(false);
    if (data && typeof data.url === "string") {
      setUrl(data.url);
      setOutcome("saved");
    } else {
      setOutcome("failed");
    }
  }

  async function remove() {
    setBusy(true);
    setOutcome(null);
    const data = await request({ method: "DELETE" });
    setBusy(false);
    if (data === false) {
      setOutcome("failed");
      return;
    }
    setUrl(null);
    setOutcome("removed");
  }

  return (
    <div className="flex flex-col items-center gap-3">
      {url ? (
        <Avatar name={t("avatar.alt")} src={url} size={96} className="size-32" />
      ) : (
        <Avatar name={name || t("avatar.alt")} size={96} className="size-32" />
      )}

      <div className="flex flex-wrap justify-center gap-2">
        <Button variant="secondary" icon={Camera} loading={busy} className="px-4" onClick={() => input.current?.click()}>
          {url ? t("avatar.change") : t("avatar.choose")}
        </Button>
        {url && (
          <Button variant="ghost" icon={Trash2} disabled={busy} className="px-4" onClick={remove}>
            {t("avatar.remove")}
          </Button>
        )}
      </div>
      <input ref={input} type="file" accept="image/*" hidden onChange={onFile} />

      <div aria-live="polite" className="w-full empty:hidden">
        {busy && <p className="text-center text-caption text-gray">{t("avatar.sending")}</p>}
        {!busy && (outcome === "saved" || outcome === "removed") && (
          <Alert variant="success" title={t(`avatar.${outcome}`)} />
        )}
        {!busy && outcome === "unreadable" && <Alert variant="error" title={t("avatar.unreadable")} />}
        {!busy && outcome === "failed" && <Alert variant="error" title={t("failed")} />}
      </div>
    </div>
  );
}
