import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SpeakButton } from "@/components/ui/speak-button";

type FakeVoice = { lang: string; localService: boolean; default: boolean; voiceURI: string };

const french: FakeVoice = { lang: "fr-FR", localService: true, default: false, voiceURI: "fr-local" };
const remoteFrench: FakeVoice = { ...french, localService: false, voiceURI: "fr-remote" };
const english: FakeVoice = { ...french, lang: "en-GB", voiceURI: "en-local" };

class FakeUtterance {
  voice: FakeVoice | null = null;
  lang = "";
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly text: string) {}
}

function installSpeech(initialVoices: FakeVoice[]) {
  let voices = initialVoices;
  const synth = Object.assign(new EventTarget(), {
    getVoices: () => voices,
    speak: vi.fn<(utterance: FakeUtterance) => void>(),
    cancel: vi.fn(),
  });

  vi.stubGlobal("speechSynthesis", synth);
  vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);

  return {
    synth,
    loadVoices(next: FakeVoice[]) {
      voices = next;
      act(() => {
        synth.dispatchEvent(new Event("voiceschanged"));
      });
    },
    lastUtterance: () => synth.speak.mock.lastCall?.[0],
  };
}

const button = (
  <SpeakButton text="Plantez un arbre." label="Écouter" stopLabel="Arrêter la lecture" lang="fr" />
);

afterEach(() => {
  // Démonter avant de retirer les API simulées : le composant s'en désabonne en partant.
  cleanup();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute("lang");
});

describe("SpeakButton : affichage", () => {
  it("ne s'affiche pas sans l'API speechSynthesis", () => {
    render(button);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("s'affiche avec une voix locale dans la bonne langue", () => {
    installSpeech([french]);
    render(button);
    expect(screen.getByRole("button", { name: "Écouter" })).toBeInTheDocument();
  });

  it("ne s'affiche pas quand la seule voix est distante", () => {
    installSpeech([remoteFrench]);
    render(button);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("ne s'affiche pas quand aucune voix ne parle la langue", () => {
    installSpeech([english]);
    render(button);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("apparaît quand les voix arrivent après le premier rendu", () => {
    const speech = installSpeech([]);
    render(button);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();

    speech.loadVoices([french]);
    expect(screen.getByRole("button", { name: "Écouter" })).toBeInTheDocument();
  });

  it("utilise la langue de la page quand aucune langue n'est précisée", () => {
    document.documentElement.lang = "en";
    installSpeech([english]);
    render(<SpeakButton text="Plant a tree." label="Listen" stopLabel="Stop" />);
    expect(screen.getByRole("button", { name: "Listen" })).toBeInTheDocument();
  });
});

describe("SpeakButton : lecture", () => {
  it("lit le texte avec la voix locale, au clavier", async () => {
    const speech = installSpeech([remoteFrench, french]);
    render(button);

    await userEvent.tab();
    await userEvent.keyboard("{Enter}");

    expect(speech.synth.speak).toHaveBeenCalledOnce();
    expect(speech.lastUtterance()).toMatchObject({ text: "Plantez un arbre.", voice: french });
    expect(screen.getByRole("button", { name: "Arrêter la lecture" })).toBeInTheDocument();
  });

  it("s'arrête au second appui", async () => {
    const speech = installSpeech([french]);
    render(button);

    await userEvent.click(screen.getByRole("button"));
    speech.synth.cancel.mockClear();
    await userEvent.click(screen.getByRole("button", { name: "Arrêter la lecture" }));

    expect(speech.synth.cancel).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Écouter" })).toBeInTheDocument();
  });

  it.each(["onend", "onerror"] as const)("revient au repos sur %s", async (event) => {
    const speech = installSpeech([french]);
    render(button);

    await userEvent.click(screen.getByRole("button"));
    act(() => speech.lastUtterance()?.[event]?.());

    expect(screen.getByRole("button", { name: "Écouter" })).toBeInTheDocument();
  });

  it("ignore la fin tardive d'une lecture déjà arrêtée", async () => {
    const speech = installSpeech([french]);
    render(button);

    await userEvent.click(screen.getByRole("button"));
    const first = speech.lastUtterance();
    await userEvent.click(screen.getByRole("button", { name: "Arrêter la lecture" }));
    await userEvent.click(screen.getByRole("button", { name: "Écouter" }));
    act(() => first?.onerror?.());

    expect(screen.getByRole("button", { name: "Arrêter la lecture" })).toBeInTheDocument();
  });

  it("ne fait rien si la voix a disparu entre l'affichage et l'appui", async () => {
    const speech = installSpeech([french]);
    render(button);
    speech.synth.getVoices = () => [];

    await userEvent.click(screen.getByRole("button"));
    expect(speech.synth.speak).not.toHaveBeenCalled();
  });

  it("coupe la voix quand le bouton disparaît pendant la lecture", async () => {
    const speech = installSpeech([french]);
    const { unmount } = render(button);

    await userEvent.click(screen.getByRole("button"));
    speech.synth.cancel.mockClear();
    unmount();

    expect(speech.synth.cancel).toHaveBeenCalledOnce();
  });

  it("ne coupe pas la voix d'un autre bouton en disparaissant au repos", () => {
    const speech = installSpeech([french]);
    const { unmount } = render(button);
    unmount();
    expect(speech.synth.cancel).not.toHaveBeenCalled();
  });
});
