import { useCallback, useEffect, useSyncExternalStore } from "react";

import type { KeyState } from "@/lib/messaging/key-session";

// Un seul état par compte pour toute la page : la liste, la conversation et les fenêtres le partagent.
const states = new Map<string, KeyState>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Relit où en est la clé, et la crée à la première visite. */
export async function refreshKeyState(userId: string): Promise<KeyState> {
  const { ensureKey } = await import("@/lib/messaging/key-session");
  const state = await ensureKey(userId);
  publishKeyState(userId, state);
  return state;
}

export function publishKeyState(userId: string, state: KeyState): void {
  states.set(userId, state);
  for (const listener of listeners) listener();
}

/** `null` tant qu'on ne sait pas. */
export function useMessageKey(userId: string): { key: KeyState | null; refresh: () => void } {
  const key = useSyncExternalStore(
    subscribe,
    () => states.get(userId) ?? null,
    () => null,
  );
  const refresh = useCallback(() => void refreshKeyState(userId), [userId]);
  useEffect(refresh, [refresh]);
  return { key, refresh };
}
