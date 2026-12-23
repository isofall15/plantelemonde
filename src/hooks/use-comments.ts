import { useCallback, useRef, useState } from "react";

import { socialRequest, type SocialErrorCode } from "@/lib/social/client";
import type { CommentItem, CommentPage } from "@/lib/social/types";

type State = {
  items: CommentItem[];
  cursor: string | null;
  loaded: boolean;
  loading: boolean;
  error: SocialErrorCode | null;
};

const empty: State = { items: [], cursor: null, loaded: false, loading: false, error: null };

/** Les commentaires d'un arbre, page par page, à la demande. */
export function useComments(plantationId: string) {
  const [state, setState] = useState<State>(empty);
  const running = useRef(false);
  const cursor = useRef<string | null>(null);

  const read = useCallback(
    async (restart: boolean) => {
      if (running.current) return;
      running.current = true;
      setState((previous) => ({ ...previous, loading: true, error: null }));

      const after = restart || !cursor.current ? "" : `&cursor=${encodeURIComponent(cursor.current)}`;
      const result = await socialRequest<CommentPage>(`/api/comments?plantation=${plantationId}${after}`);
      running.current = false;
      if (!result.ok) {
        setState((previous) => ({ ...previous, loading: false, error: result.code }));
        return;
      }
      cursor.current = result.data.nextCursor;
      setState((previous) => ({
        items: restart ? result.data.items : [...previous.items, ...result.data.items],
        cursor: result.data.nextCursor,
        loaded: true,
        loading: false,
        error: null,
      }));
    },
    [plantationId],
  );

  return {
    ...state,
    loadMore: useCallback(() => read(false), [read]),
    reload: useCallback(() => read(true), [read]),
    remove: useCallback(
      (id: string) => setState((previous) => ({ ...previous, items: previous.items.filter((item) => item.id !== id) })),
      [],
    ),
  };
}
