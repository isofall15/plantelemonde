"use client";

import { useCallback, useSyncExternalStore } from "react";

import { findLocalVoice } from "@/lib/utils/speech";

function subscribe(onChange: () => void) {
  if (!("speechSynthesis" in window)) return () => {};

  // La liste des voix arrive souvent après le premier rendu.
  window.speechSynthesis.addEventListener("voiceschanged", onChange);
  return () => window.speechSynthesis.removeEventListener("voiceschanged", onChange);
}

/**
 * URI de la voix locale à utiliser, ou `null` si la lecture vocale n'est pas possible.
 * Sans `lang`, la langue est celle du document.
 */
export function useLocalVoice(lang?: string): string | null {
  const getSnapshot = useCallback(() => {
    if (!("speechSynthesis" in window)) return null;
    const voices = window.speechSynthesis.getVoices();
    return findLocalVoice(voices, lang ?? document.documentElement.lang)?.voiceURI ?? null;
  }, [lang]);

  return useSyncExternalStore(subscribe, getSnapshot, () => null);
}
