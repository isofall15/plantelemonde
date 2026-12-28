import { useEffect, useRef } from "react";

export const POLL_MS = 60_000;

/**
 * Relit chaque minute le `data` d'une adresse publique, tant que la page est regardée et en ligne.
 * Sans adresse, ne demande rien. Une panne ou un refus laissent ce qui est affiché.
 */
export function usePolledData(source: string | undefined, onData: (data: unknown) => void): void {
  const latest = useRef(onData);
  useEffect(() => {
    latest.current = onData;
  });

  useEffect(() => {
    if (!source) return;
    const read = async () => {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      try {
        const response = await fetch(source);
        // Lue même refusée : un contenu non lu garde la requête ouverte dans le navigateur.
        const body = (await response.json()) as { data?: unknown };
        if (response.ok) latest.current(body.data);
      } catch {
        // Sans réseau, ou réponse illisible : rien ne change.
      }
    };
    const timer = setInterval(read, POLL_MS);
    return () => clearInterval(timer);
  }, [source]);
}
