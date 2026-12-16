import { describe, expect, it } from "vitest";

import { getInitials } from "@/lib/utils/initials";
import { findLocalVoice } from "@/lib/utils/speech";

describe("getInitials", () => {
  it.each([
    ["Awa Diatta", "AD"],
    ["  awa   diatta  ", "AD"],
    ["Ismaila", "I"],
    ["Jean Pierre Sagna", "JP"],
    ["Élise Ñang", "ÉÑ"],
    ["", ""],
    ["   ", ""],
  ])("%j donne %j", (name, expected) => {
    expect(getInitials(name)).toBe(expected);
  });
});

describe("findLocalVoice", () => {
  const voice = (voiceURI: string, lang: string, localService = true, isDefault = false) => ({
    voiceURI,
    lang,
    localService,
    default: isDefault,
  });

  it("préfère la correspondance exacte de région", () => {
    const voices = [voice("ca", "fr-CA"), voice("fr", "fr-FR")];
    expect(findLocalVoice(voices, "fr-FR")?.voiceURI).toBe("fr");
  });

  it("préfère ensuite la voix par défaut de la langue", () => {
    const voices = [voice("ca", "fr-CA"), voice("fr", "fr-FR", true, true)];
    expect(findLocalVoice(voices, "fr")?.voiceURI).toBe("fr");
  });

  it("accepte n'importe quelle voix locale de la langue en dernier recours", () => {
    expect(findLocalVoice([voice("ca", "fr-CA")], "fr")?.voiceURI).toBe("ca");
  });

  it("comprend la notation d'Android", () => {
    expect(findLocalVoice([voice("android", "fr_FR")], "fr-FR")?.voiceURI).toBe("android");
  });

  it("écarte les voix distantes", () => {
    expect(findLocalVoice([voice("cloud", "fr-FR", false, true)], "fr")).toBeUndefined();
  });

  it("écarte les autres langues", () => {
    expect(findLocalVoice([voice("en", "en-GB")], "fr")).toBeUndefined();
  });

  it("ne renvoie rien sans langue", () => {
    expect(findLocalVoice([voice("fr", "fr-FR")], "")).toBeUndefined();
  });
});
