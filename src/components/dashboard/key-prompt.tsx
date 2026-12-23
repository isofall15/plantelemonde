"use client";

import { lazy, Suspense } from "react";

import type { KeyState } from "@/lib/messaging/key-session";

// Rien n'est téléchargé tant que la clé est en ordre.
const RecoveryCodeDialog = lazy(() =>
  import("./recovery-code-dialog").then((module) => ({ default: module.RecoveryCodeDialog })),
);
const UnlockPanel = lazy(() => import("./unlock-panel").then((module) => ({ default: module.UnlockPanel })));

type KeyPromptProps = { userId: string; state: KeyState | null; onUnlocked: () => void };

/** Ce que la messagerie demande pour la clé : garder son code, ou le donner. */
export function KeyPrompt({ userId, state, onUnlocked }: KeyPromptProps) {
  if (state?.status === "locked") {
    return (
      <Suspense fallback={null}>
        <UnlockPanel userId={userId} onUnlocked={onUnlocked} />
      </Suspense>
    );
  }
  if (state?.status !== "ready" || !state.pendingCode) return null;

  return (
    <Suspense fallback={null}>
      <RecoveryCodeDialog key={state.keyId} userId={userId} keyId={state.keyId} code={state.pendingCode} />
    </Suspense>
  );
}
