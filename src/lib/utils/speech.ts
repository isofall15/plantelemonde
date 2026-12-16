type VoiceInfo = Pick<SpeechSynthesisVoice, "lang" | "localService" | "default" | "voiceURI">;

// Android annonce parfois ses langues sous la forme « fr_FR ».
const normalize = (lang: string) => lang.toLowerCase().replace(/_/g, "-");
const baseOf = (lang: string) => normalize(lang).split("-")[0];

/**
 * Choisit une voix installée sur l'appareil pour la langue demandée.
 * Les voix distantes sont écartées : elles consommeraient des données mobiles
 * et enverraient le texte à un tiers.
 */
export function findLocalVoice<T extends VoiceInfo>(voices: readonly T[], lang: string): T | undefined {
  if (!lang) return undefined;

  const candidates = voices.filter((voice) => voice.localService && baseOf(voice.lang) === baseOf(lang));

  return (
    candidates.find((voice) => normalize(voice.lang) === normalize(lang)) ??
    candidates.find((voice) => voice.default) ??
    candidates[0]
  );
}
