"use client";

import { KeyRound, Unlock } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState, type FormEvent } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SpeakButton } from "@/components/ui/speak-button";
import { publishKeyState } from "@/hooks/use-message-key";
import { RECOVERY_CODE_DIGITS, readRecoveryCode } from "@/lib/messaging/recovery";

type UnlockPanelProps = { userId: string; onUnlocked: () => void };

/** Un nouvel appareil : le code de secours rouvre les messages, ou un nouveau code repart de zéro. */
export function UnlockPanel({ userId, onUnlocked }: UnlockPanelProps) {
  const t = useTranslations("messaging.unlock");
  const field = useId();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"wrong" | "failed" | null>(null);
  const [lost, setLost] = useState(false);

  async function unlock(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const { unlockKey } = await import("@/lib/messaging/key-session");
    const result = await unlockKey(userId, code).catch(() => "unavailable" as const);
    setBusy(false);
    if (result === "unlocked") return onUnlocked();
    setError(result === "wrong" ? "wrong" : "failed");
  }

  async function restart() {
    setBusy(true);
    setError(null);
    const { createKey } = await import("@/lib/messaging/key-session");
    const state = await createKey(userId, { replace: true }).catch(() => ({ status: "unavailable" }) as const);
    setBusy(false);
    if (state.status !== "ready") return setError("failed");
    publishKeyState(userId, state);
  }

  return (
    <section
      aria-labelledby={`${field}-title`}
      className="flex flex-col gap-4 rounded-xl border-2 border-primary bg-surface p-4 shadow-card"
      data-unlock-panel
    >
      <div className="flex items-start gap-3">
        <KeyRound aria-hidden className="size-10 shrink-0 text-primary" />
        <h2 id={`${field}-title`} className="flex-1 text-h3">
          {t("title")}
        </h2>
        <SpeakButton
          text={`${t("title")}. ${t("explain")}`}
          label={t("listen")}
          stopLabel={t("stopListening")}
          className="shrink-0"
        />
      </div>
      {lost ? (
        <>
          <p className="text-body text-dark">{t("lostExplain")}</p>
          {error && <Alert variant="error" title={t(error)} />}
          <Button variant="destructive" loading={busy} onClick={() => void restart()} data-new-code>
            {t("restart")}
          </Button>
          <Button variant="ghost" onClick={() => setLost(false)}>
            {t("cancel")}
          </Button>
        </>
      ) : (
        <form onSubmit={(event) => void unlock(event)} className="flex flex-col gap-3">
          <p className="text-body text-dark">{t("explain")}</p>
          <label htmlFor={field} className="text-button">
            {t("label")}
          </label>
          <Input
            id={field}
            dir="ltr"
            inputMode="numeric"
            autoComplete="off"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            data-code-field
          />
          {error && <Alert variant="error" title={t(error)} />}
          <Button
            type="submit"
            icon={Unlock}
            loading={busy}
            disabled={readRecoveryCode(code).length !== RECOVERY_CODE_DIGITS}
          >
            {t("submit")}
          </Button>
          <Button variant="ghost" onClick={() => setLost(true)} data-lost-code>
            {t("lost")}
          </Button>
        </form>
      )}
    </section>
  );
}
