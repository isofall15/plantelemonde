import { useCallback, useEffect, useMemo, useState } from "react";

import { fetchView } from "@/lib/map/client";
import type { MapFilterValues } from "@/lib/map/filters";
import { createViewLoader } from "@/lib/map/loader";
import type { Box, MapView } from "@/lib/map/types";

/** Ce que l'écran montre de la carte. */
export type MapFrame = { viewport: Box; zoom: number };

type State = { view: MapView | null; status: "loading" | "ready" | "error" };

/** Les arbres de ce que la carte montre. Pendant un chargement ou après un échec, `view` reste la précédente. */
export function useMapData(frame: MapFrame | null, filters: MapFilterValues, saver: boolean, online: boolean) {
  const [state, setState] = useState<State>({ view: null, status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const loader = useMemo(
    () =>
      createViewLoader({
        load: fetchView,
        notify: (event) => setState((previous) => ({ view: previous.view, ...event })),
      }),
    [],
  );

  useEffect(() => () => loader.dispose(), [loader]);
  useEffect(() => {
    if (frame) loader.show({ ...frame, filters, saver, online });
  }, [loader, frame, filters, saver, online, attempt]);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);
  return { ...state, retry };
}
