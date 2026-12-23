import { useEffect } from "react";

const PREFIX = /^\(\d+\+?\) /;

/** « (3) Mes messages » : le nombre de nouvelles se voit même quand l'onglet est caché. */
export function withCount(title: string, count: number): string {
  const bare = title.replace(PREFIX, "");
  return count > 0 ? `(${count > 99 ? "99+" : count}) ${bare}` : bare;
}

export function useTitleCount(count: number): void {
  useEffect(() => {
    const apply = () => {
      const next = withCount(document.title, count);
      if (document.title !== next) document.title = next;
    };
    apply();
    // Chaque page remplace le titre : on le complète de nouveau.
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => {
      observer.disconnect();
      document.title = withCount(document.title, 0);
    };
  }, [count]);
}
