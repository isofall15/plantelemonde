"use client";

import { Square, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useLocalVoice } from "@/hooks/use-local-voice";
import { cn } from "@/lib/utils/cn";

import { buttonVariants } from "./button";

type SpeakButtonProps = {
  text: string;
  /** Nom accessible au repos, par exemple « Écouter ». */
  label: string;
  /** Nom accessible pendant la lecture, par exemple « Arrêter la lecture ». */
  stopLabel: string;
  /** Langue du texte. Par défaut, la langue de la page. */
  lang?: string;
  className?: string;
};

export function SpeakButton({ text, label, stopLabel, lang, className }: SpeakButtonProps) {
  const voiceURI = useLocalVoice(lang);
  const [speaking, setSpeaking] = useState(false);
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  useEffect(
    () => () => {
      // On ne coupe la voix en quittant la page que si c'est ce bouton qui parle.
      if (utteranceRef.current) window.speechSynthesis.cancel();
    },
    [],
  );

  if (!voiceURI) return null;

  function stop() {
    utteranceRef.current = null;
    setSpeaking(false);
    window.speechSynthesis.cancel();
  }

  function speak() {
    const synth = window.speechSynthesis;
    const voice = synth.getVoices().find((candidate) => candidate.voiceURI === voiceURI);
    if (!voice) return;

    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.lang = voice.lang;

    const finish = () => {
      if (utteranceRef.current !== utterance) return;
      utteranceRef.current = null;
      setSpeaking(false);
    };
    utterance.onend = finish;
    utterance.onerror = finish;

    utteranceRef.current = utterance;
    setSpeaking(true);
    synth.speak(utterance);
  }

  const Icon = speaking ? Square : Volume2;

  return (
    <button
      type="button"
      onClick={speaking ? stop : speak}
      aria-label={speaking ? stopLabel : label}
      className={cn(buttonVariants({ variant: "secondary" }), "size-12 rounded-full p-0", className)}
    >
      <Icon aria-hidden className="size-6" />
    </button>
  );
}
