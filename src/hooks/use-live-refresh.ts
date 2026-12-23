import { useEffect, useSyncExternalStore } from "react";

import { messagingLimits } from "@/constants/messaging";
import { MESSAGES_SIGNAL, realtimeStatus } from "@/lib/messaging/signals";

import { useDataSaver } from "./use-data-saver";

/**
 * Rappelle `refresh` dès qu'il peut y avoir du nouveau : au signal en temps réel, au retour du réseau
 * ou sur la page, et à intervalles réguliers quand le temps réel n'est pas branché (ou en économie de
 * données, où il ne l'est jamais).
 */
export function useLiveRefresh(refresh: () => void): void {
  const [saver] = useDataSaver();
  const live = useSyncExternalStore(realtimeStatus.subscribe, realtimeStatus.get, () => false);

  useEffect(() => {
    const visible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener(MESSAGES_SIGNAL, refresh);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.removeEventListener(MESSAGES_SIGNAL, refresh);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [refresh]);

  useEffect(() => {
    // Le branchement du temps réel a pu manquer un message arrivé juste avant.
    if (live) {
      refresh();
      return;
    }
    const timer = window.setInterval(
      () => {
        // Rien à relire pour un onglet que personne ne regarde, ni sans réseau.
        if (document.visibilityState === "visible" && navigator.onLine) refresh();
      },
      saver ? messagingLimits.saverPollMs : messagingLimits.pollMs,
    );
    return () => window.clearInterval(timer);
  }, [live, saver, refresh]);
}
