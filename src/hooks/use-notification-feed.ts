import { useCallback, useEffect, useRef, useState } from "react";

import { socialLimits } from "@/constants/social";
import { announceMessages, realtimeStatus } from "@/lib/messaging/signals";
import { socialRequest } from "@/lib/social/client";
import { NOTIFICATIONS_CHANGED } from "@/lib/social/notification-kinds";
import { watchChannel, type RealtimeLike } from "@/lib/social/realtime";
import type { NotificationFeed } from "@/lib/social/types";

import { useDataSaver } from "./use-data-saver";

/** Le client Realtime n'est téléchargé que pour une personne connectée, et hors économie de données. */
async function realtimeClient(): Promise<RealtimeLike> {
  const { createRealtime } = await import("@/lib/supabase/realtime");
  return createRealtime() as unknown as RealtimeLike;
}

/**
 * Le nombre de nouvelles non lues, tenu à jour : par un signal en temps réel quand la connexion le
 * permet, sinon par une relecture espacée, plus espacée encore en économie de données.
 */
export function useNotificationFeed(connect: () => Promise<RealtimeLike> = realtimeClient): number {
  const [saver] = useDataSaver();
  const [unread, setUnread] = useState(0);
  const [channel, setChannel] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  // Chaque changement redemande le compte au serveur.
  const [round, setRound] = useState(0);
  const connectRef = useRef(connect);
  const load = useCallback(() => setRound((value) => value + 1), []);

  useEffect(() => {
    let outdated = false;
    void socialRequest<NotificationFeed>("/api/notifications/unread").then((result) => {
      // Une réponse plus lente que la demande suivante ne doit pas l'écraser.
      if (outdated || !result.ok) return;
      setUnread(result.data.unread);
      setChannel(result.data.channel);
    });
    return () => {
      outdated = true;
    };
  }, [round]);

  useEffect(() => {
    window.addEventListener(NOTIFICATIONS_CHANGED, load);
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED, load);
  }, [load]);

  useEffect(() => {
    if (!channel || saver) return;
    let stop: (() => void) | null = null;
    let cancelled = false;
    connectRef
      .current()
      .then((client) => {
        if (cancelled) return;
        stop = watchChannel(client, channel, {
          onSignal: load,
          onMessage: announceMessages,
          onStatus: (connected) => {
            if (cancelled) return;
            setLive(connected);
            realtimeStatus.set(connected);
          },
        });
      })
      // Module ou connexion indisponibles : la relecture espacée prend le relais.
      .catch(() => {});
    return () => {
      cancelled = true;
      stop?.();
      setLive(false);
      realtimeStatus.set(false);
    };
  }, [channel, saver, load]);

  useEffect(() => {
    if (live) return;
    const timer = window.setInterval(
      () => {
        // Rien à relire pour un onglet que personne ne regarde, ni sans réseau.
        if (document.visibilityState === "visible" && navigator.onLine) load();
      },
      saver ? socialLimits.saverPollMs : socialLimits.pollMs,
    );
    return () => window.clearInterval(timer);
  }, [live, saver, load]);

  return unread;
}
