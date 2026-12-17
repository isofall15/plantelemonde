import { useCallback, useEffect, useState } from "react";

import { fetchTree, MapRequestError } from "@/lib/map/client";
import type { MapTree } from "@/lib/map/types";

export type MapTreeState =
  | { status: "loading" }
  | { status: "ready"; tree: MapTree }
  /** L'arbre a été retiré depuis que la carte l'a montré. */
  | { status: "gone" }
  | { status: "error" };

const loading: MapTreeState = { status: "loading" };

/** La fiche d'un arbre, demandée à l'ouverture. */
export function useMapTree(id: string): { state: MapTreeState; retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const request = `${id}#${attempt}`;
  const [result, setResult] = useState<{ request: string; state: MapTreeState } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchTree(id, controller.signal).then(
      (tree) => setResult({ request, state: { status: "ready", tree } }),
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const gone = error instanceof MapRequestError && error.status === 404;
        setResult({ request, state: { status: gone ? "gone" : "error" } });
      },
    );
    return () => controller.abort();
  }, [id, request]);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);
  return { state: result?.request === request ? result.state : loading, retry };
}
