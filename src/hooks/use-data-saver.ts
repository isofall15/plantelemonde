import { useCallback, useSyncExternalStore } from "react";

import { applyDataSaver, dataSaverEnabled, readChoice, saveChoice, type ConnectionInfo } from "@/lib/utils/data-saver";

type Connection = ConnectionInfo & Partial<EventTarget>;

const listeners = new Set<() => void>();
/** Le choix de cette visite, pour les navigateurs qui refusent de le mémoriser. */
let visitChoice: boolean | null = null;

const connectionOf = () => (navigator as Navigator & { connection?: Connection }).connection;

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  const connection = connectionOf();
  const onConnection = () => {
    applyDataSaver(snapshot());
    onChange();
  };
  connection?.addEventListener?.("change", onConnection);
  return () => {
    listeners.delete(onChange);
    connection?.removeEventListener?.("change", onConnection);
  };
}

const snapshot = () => dataSaverEnabled(visitChoice ?? readChoice(() => window.localStorage), connectionOf());

/** Le mode économie de données : ce que le visiteur a choisi, sinon ce que sa connexion suggère. */
export function useDataSaver(): [boolean, (enabled: boolean) => void] {
  const enabled = useSyncExternalStore(subscribe, snapshot, () => false);
  const choose = useCallback((next: boolean) => {
    visitChoice = next;
    saveChoice(() => window.localStorage, next);
    applyDataSaver(next);
    for (const listener of listeners) listener();
  }, []);
  return [enabled, choose];
}
