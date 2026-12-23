import { useSyncExternalStore } from "react";

const noChange = () => () => {};

/**
 * Le fuseau de l'appareil, une fois la page dans le navigateur. Avant, « UTC », comme sur le serveur :
 * les deux rendus restent identiques.
 */
export function useTimeZone(): string {
  return useSyncExternalStore(
    noChange,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => "UTC",
  );
}
