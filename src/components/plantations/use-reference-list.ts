"use client";

import { useCallback, useEffect, useState } from "react";

type State<T> = { status: "loading" } | { status: "ready"; data: T } | { status: "failed" };

// Une liste chargée sert pour le reste de la visite, d'une étape à l'autre.
const loaded = new Map<string, Promise<unknown>>();

function load(url: string): Promise<unknown> {
  let pending = loaded.get(url);
  if (!pending) {
    pending = fetch(url).then(async (response) => {
      if (!response.ok) throw new Error(`liste indisponible : ${response.status}`);
      return ((await response.json()) as { data: unknown }).data;
    });
    // Un échec ne se garde pas : le prochain essai refait la requête.
    pending.catch(() => loaded.delete(url));
    loaded.set(url, pending);
  }
  return pending;
}

/** Oublie les listes chargées. Pour les tests. */
export function forgetReferenceLists(): void {
  loaded.clear();
}

/** Une liste de `/api/references/`, demandée quand l'écran qui s'en sert s'ouvre. */
export function useReferenceList<T>(url: string): State<T> & { retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; state: State<T> }>();
  const key = `${url}#${attempt}`;

  useEffect(() => {
    let cancelled = false;
    load(url).then(
      (data) => {
        if (!cancelled) setResult({ key, state: { status: "ready", data: data as T } });
      },
      () => {
        if (!cancelled) setResult({ key, state: { status: "failed" } });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [url, key]);

  const retry = useCallback(() => setAttempt((previous) => previous + 1), []);
  const state: State<T> = result?.key === key ? result.state : { status: "loading" };
  return { ...state, retry };
}
