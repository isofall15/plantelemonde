"use client";

import { usePathname } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { useOnline } from "@/hooks/use-online";
import type { Locale } from "@/i18n/locales";
import { captureInstallPrompt } from "@/lib/offline/install";
import { registerServiceWorker, type ApplyUpdate } from "@/lib/offline/service-worker";
import { startSyncTriggers, type SyncTriggers } from "@/lib/offline/sync-triggers";

import { OfflineBanner } from "./offline-banner";
import { SyncStatus } from "./sync-status";
import { UpdatePrompt } from "./update-prompt";

/** Ce que l'application fait sur toutes les pages : Service Worker, envois différés, état du réseau. */
export function PwaShell() {
  const t = useTranslations("offline");
  const locale = useLocale() as Locale;
  const online = useOnline();
  const pathname = usePathname();
  const [update, setUpdate] = useState<{ apply: ApplyUpdate } | null>(null);
  const sync = useRef<SyncTriggers | null>(null);

  useEffect(() => captureInstallPrompt(), []);

  useEffect(() => {
    // En développement, un Service Worker servirait des fichiers périmés.
    if (process.env.NODE_ENV !== "production") return;
    void registerServiceWorker({ locale, onUpdate: (apply) => setUpdate({ apply }) });
  }, [locale]);

  useEffect(() => {
    const triggers = startSyncTriggers();
    sync.current = triggers;
    return () => triggers.stop();
  }, []);

  // Après une reconnexion, la page change sans se recharger : les envois en attente repartent.
  useEffect(() => {
    void sync.current?.run();
  }, [pathname]);

  return (
    <div>
      {/* Masqué quand la page a son propre bandeau (galerie, carte). */}
      <div aria-live="polite" className="[body:has(main_[data-offline-banner])_&]:hidden">
        {!online && <OfflineBanner offline message={t("banner")} />}
      </div>
      <SyncStatus />
      {update && <UpdatePrompt onApply={update.apply} onLater={() => setUpdate(null)} />}
    </div>
  );
}
