"use client";

import { useEffect, useRef, useState } from "react";

import { DATA_SAVER_ATTRIBUTE } from "@/lib/utils/data-saver";
import { formatNumber } from "@/lib/utils/format";

const DURATION_MS = 1500;
const REFRESH_MS = 60_000;

/** D'où part la montée : un peu sous le chiffre réel, jamais de zéro. */
const startOf = (value: number) => Math.max(Math.min(1, value), value - Math.ceil(value * 0.08));

type AnimatedCounterProps = {
  value: number;
  locale: string;
  /** Adresse des chiffres clés. Renseignée, le nombre d'arbres y est relu chaque minute. */
  source?: string | undefined;
};

/**
 * Le compteur mondial. Le serveur écrit le vrai chiffre ; le navigateur ne fait que l'animer, à
 * son apparition, puis quand il change. Les lecteurs d'écran lisent toujours la valeur finale.
 */
export function AnimatedCounter({ value, locale, source }: AnimatedCounterProps) {
  const root = useRef<HTMLSpanElement>(null);
  const last = useRef<number | null>(null);
  const [visible, setVisible] = useState(false);
  const [target, setTarget] = useState(value);
  // Valeur d'une image de l'animation ; `null` en dehors, et la valeur réelle s'affiche.
  const [frame, setFrame] = useState<number | null>(null);

  useEffect(() => {
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      setVisible(true);
      observer.disconnect();
    });
    observer.observe(root.current!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    const from = last.current ?? startOf(target);
    last.current = target;
    const still = document.documentElement.hasAttribute(DATA_SAVER_ATTRIBUTE);
    if (from === target || still || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let startedAt = 0;
    let request = 0;
    const step = (now: number) => {
      startedAt ||= now;
      const progress = Math.min(1, (now - startedAt) / DURATION_MS);
      const running = progress < 1;
      setFrame(running ? Math.round(from + (target - from) * (1 - (1 - progress) ** 3)) : null);
      if (running) request = requestAnimationFrame(step);
    };
    request = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(request);
      setFrame(null);
    };
  }, [visible, target]);

  useEffect(() => {
    if (!source) return;
    const refresh = async () => {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      try {
        const response = await fetch(source);
        if (!response.ok) return;
        const body = (await response.json()) as { data?: { trees?: unknown } };
        const trees = body.data?.trees;
        if (typeof trees === "number" && Number.isSafeInteger(trees) && trees >= 0) setTarget(trees);
      } catch {
        // Sans réseau, le dernier chiffre reçu reste affiché.
      }
    };
    const timer = setInterval(refresh, REFRESH_MS);
    return () => clearInterval(timer);
  }, [source]);

  const final = formatNumber(target, locale);
  return (
    <span ref={root} className="inline-grid justify-items-center tabular-nums">
      {/* Réserve la largeur de la valeur finale : rien ne bouge autour du compteur. */}
      <span aria-hidden className="invisible col-start-1 row-start-1">
        {final}
      </span>
      <span aria-hidden data-counter className="col-start-1 row-start-1">
        {frame === null ? final : formatNumber(frame, locale)}
      </span>
      <span className="sr-only">{final}</span>
    </span>
  );
}
