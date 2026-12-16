"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

type TurnstileApi = {
  render: (container: HTMLElement, options: Record<string, unknown>) => string;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

let loading: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);

  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      script.remove();
      loading = null;
      reject(new Error("Turnstile n'a pas pu être chargé"));
    };
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : fail());
    script.onerror = fail;
    document.head.append(script);
  });
  return loading;
}

/** Jeton du widget, et de quoi en redemander un : un jeton ne sert qu'une fois. */
export function useTurnstile() {
  const [token, setToken] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const reset = useCallback(() => {
    setToken(null);
    setRound((value) => value + 1);
  }, []);
  return { token, round, setToken, reset };
}

type TurnstileWidgetProps = {
  /** Change de valeur pour demander un nouveau jeton : le widget est recréé. */
  round: number;
  onToken: (token: string | null) => void;
  locale: string;
};

export function TurnstileWidget({ round, onToken, locale }: TurnstileWidgetProps) {
  const t = useTranslations("auth");
  const container = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

  useEffect(() => {
    const element = container.current;
    if (!element || !sitekey || failed) return;

    let widgetId: string | null = null;
    let cancelled = false;
    loadTurnstile()
      .then((api) => {
        if (cancelled) return;
        widgetId = api.render(element, {
          sitekey,
          language: locale,
          theme: "light",
          // Le widget large demande 300 px : sur un petit téléphone, le compact tient. La place
          // se mesure sur le parent : tant qu'il est vide, le conteneur est masqué.
          size: (element.parentElement?.clientWidth ?? 0) < 300 ? "compact" : "flexible",
          callback: (value: string) => onToken(value),
          "expired-callback": () => onToken(null),
          "error-callback": () => onToken(null),
        });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
      if (widgetId !== null) window.turnstile?.remove(widgetId);
    };
  }, [sitekey, locale, onToken, round, attempt, failed]);

  if (failed) {
    return (
      <Alert variant="warning" title={t("captcha.loadError")}>
        <Button
          variant="secondary"
          size="lg"
          onClick={() => {
            setFailed(false);
            setAttempt((value) => value + 1);
          }}
        >
          {t("captcha.retry")}
        </Button>
      </Alert>
    );
  }

  return <div ref={container} role="group" aria-label={t("captcha.label")} className="flex justify-center empty:hidden" />;
}
