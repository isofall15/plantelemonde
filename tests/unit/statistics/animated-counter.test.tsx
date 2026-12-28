// Le compteur mondial : le vrai chiffre dès le serveur, une animation discrète, une relecture douce.
import { act, render } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AnimatedCounter } from "@/components/statistics/animated-counter";

let appear: () => void = () => {};
let frames: FrameRequestCallback[] = [];
let reducedMotion = false;

class Observer {
  constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
    appear = () => act(() => callback([{ isIntersecting: true }]));
  }
  observe() {}
  disconnect() {}
}

/** Joue l'image d'animation en attente, à l'instant donné. */
function frameAt(time: number) {
  const waiting = frames;
  frames = [];
  act(() => waiting.forEach((frame) => frame(time)));
}

const shown = (container: HTMLElement) => container.querySelector("[data-counter]")!.textContent;
const spoken = (container: HTMLElement) => container.querySelector(".sr-only")!.textContent;

beforeEach(() => {
  frames = [];
  reducedMotion = false;
  appear = () => {};
  vi.stubGlobal("IntersectionObserver", Observer);
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: reducedMotion && query.includes("reduce") }));
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => frames.push(frame));
  vi.stubGlobal("cancelAnimationFrame", () => {
    frames = [];
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("rendu serveur", () => {
  it.each([
    ["fr", 12_480, "12 480"],
    ["en", 12_480, "12,480"],
    ["en", 7, "7"],
  ])("en %s, écrit %i tel quel dans le HTML", (locale, value, expected) => {
    const html = renderToString(<AnimatedCounter value={value} locale={locale} />).replaceAll("&nbsp;", " ");
    const host = document.createElement("div");
    host.innerHTML = html;

    expect(shown(host)).toBe(expected);
    expect(spoken(host)).toBe(expected);
  });

  it("n'écrit jamais de zéro d'attente", () => {
    const host = document.createElement("div");
    host.innerHTML = renderToString(<AnimatedCounter value={5_432} locale="en" />);

    for (const part of host.querySelectorAll("span span")) expect(part.textContent).toBe("5,432");
  });

  it("réserve la place de la valeur finale", () => {
    const { container } = render(<AnimatedCounter value={12_480} locale="en" />);

    expect(container.querySelector(".invisible")).toHaveTextContent("12,480");
  });
});

describe("animation", () => {
  it("ne commence pas tant que le compteur n'est pas à l'écran", () => {
    const { container } = render(<AnimatedCounter value={1_000} locale="en" />);

    expect(frames).toHaveLength(0);
    expect(shown(container)).toBe("1,000");
  });

  it("à l'apparition, monte d'un peu moins jusqu'à la valeur en une seconde et demie", () => {
    const { container } = render(<AnimatedCounter value={1_000} locale="en" />);
    appear();

    frameAt(100);
    expect(shown(container)).toBe("920");

    frameAt(850);
    const halfway = Number(shown(container)!.replace(",", ""));
    expect(halfway).toBeGreaterThan(920);
    expect(halfway).toBeLessThan(1_000);

    frameAt(1_600);
    expect(shown(container)).toBe("1,000");
    expect(frames).toHaveLength(0);
  });

  it("les lecteurs d'écran lisent la valeur finale pendant toute la montée", () => {
    const { container } = render(<AnimatedCounter value={1_000} locale="en" />);
    appear();
    frameAt(100);

    expect(spoken(container)).toBe("1,000");
    expect(container.querySelector("[data-counter]")).toHaveAttribute("aria-hidden", "true");
  });

  it.each([0, 1])("avec %i, il n'y a rien à animer", (value) => {
    render(<AnimatedCounter value={value} locale="en" />);
    appear();

    expect(frames).toHaveLength(0);
  });

  it("un petit nombre ne repart pas de zéro", () => {
    const { container } = render(<AnimatedCounter value={2} locale="en" />);
    appear();
    frameAt(100);

    expect(shown(container)).toBe("1");
  });

  it("avec « réduire les animations », la valeur ne bouge pas", () => {
    reducedMotion = true;
    const { container } = render(<AnimatedCounter value={1_000} locale="en" />);
    appear();

    expect(frames).toHaveLength(0);
    expect(shown(container)).toBe("1,000");
  });

  it("s'arrête quand le compteur disparaît", () => {
    const { unmount } = render(<AnimatedCounter value={1_000} locale="en" />);
    appear();
    frameAt(100);
    unmount();

    expect(frames).toHaveLength(0);
  });
});

describe("relecture", () => {
  const source = "/api/statistics/summary";
  const answer = (trees: unknown, ok = true) => ({ ok, json: async () => ({ data: { trees } }) });
  const fetchMock = vi.fn();

  const minute = () => act(() => vi.advanceTimersByTimeAsync(60_000));

  beforeEach(() => {
    reducedMotion = true;
    // Seule l'horloge de la relecture est simulée : les images d'animation restent jouées à la main.
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  });

  it("sans adresse, ne demande rien", async () => {
    render(<AnimatedCounter value={10} locale="en" />);
    await minute();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("relit le nombre d'arbres au bout d'une minute, sans recharger la page", async () => {
    fetchMock.mockResolvedValue(answer(1_234));
    const { container } = render(<AnimatedCounter value={1_200} locale="en" source={source} />);
    expect(fetchMock).not.toHaveBeenCalled();

    await minute();

    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(source);
    expect(shown(container)).toBe("1,234");
    expect(spoken(container)).toBe("1,234");
  });

  it("anime depuis l'ancienne valeur quand le nombre change", async () => {
    reducedMotion = false;
    fetchMock.mockResolvedValue(answer(2_000));
    const { container } = render(<AnimatedCounter value={1_000} locale="en" source={source} />);
    appear();
    frameAt(100);
    frameAt(1_700);

    await minute();
    frameAt(70_000);

    expect(shown(container)).toBe("1,000");
    frameAt(72_000);
    expect(shown(container)).toBe("2,000");
  });

  it.each([
    ["la page est en arrière-plan", () => vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden")],
    ["l'appareil est hors ligne", () => vi.spyOn(navigator, "onLine", "get").mockReturnValue(false)],
  ])("ne demande rien quand %s", async (_label, arrange) => {
    arrange();
    render(<AnimatedCounter value={10} locale="en" source={source} />);
    await minute();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["le réseau tombe", () => fetchMock.mockRejectedValue(new TypeError("Failed to fetch"))],
    ["le serveur refuse", () => fetchMock.mockResolvedValue(answer(99, false))],
    ["la réponse n'a pas de nombre", () => fetchMock.mockResolvedValue(answer("beaucoup"))],
    ["le nombre est négatif", () => fetchMock.mockResolvedValue(answer(-3))],
    ["la réponse n'a pas de données", () => fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) })],
  ])("garde le dernier chiffre quand %s", async (_label, arrange) => {
    arrange();
    const { container } = render(<AnimatedCounter value={10} locale="en" source={source} />);
    await minute();

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(shown(container)).toBe("10");
  });

  // Un refus a un contenu : tant qu'il n'est pas lu, le navigateur garde la requête ouverte.
  it("lit la réponse jusqu'au bout, même refusée", async () => {
    const refused = new Response('{"error":{"code":"RATE_LIMITED"}}', { status: 429 });
    fetchMock.mockResolvedValue(refused);
    render(<AnimatedCounter value={10} locale="en" source={source} />);
    await minute();

    expect(refused.bodyUsed).toBe(true);
  });

  it("arrête de demander quand le compteur disparaît", async () => {
    fetchMock.mockResolvedValue(answer(11));
    const { unmount } = render(<AnimatedCounter value={10} locale="en" source={source} />);
    unmount();
    await minute();

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
