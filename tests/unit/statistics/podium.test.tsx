// Le podium : ce qu'il montre, et quand il se met à jour.
import { act, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Podium } from "@/components/statistics/podium";
import { podiumFixture } from "@/components/ui/styleguide/podium-fixture";
import type { PodiumPlanter } from "@/lib/statistics/podium";

import { messages, renderWithIntl } from "../helpers/render-with-intl";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/i18n/navigation", () => ({
  Link: ({
    href,
    prefetch,
    ...props
  }: Omit<ComponentProps<"a">, "href"> & { href: string | { params: { id: string } }; prefetch?: boolean }) => (
    <a href={typeof href === "string" ? href : `profil-${href.params.id}`} data-prefetch={String(prefetch)} {...props} />
  ),
}));

const t = messages.fr.stats.podium;
const [aminata, moussa, fatou] = podiumFixture as [PodiumPlanter, PodiumPlanter, PodiumPlanter];
const places = () => within(screen.getByRole("list", { name: t.title })).getAllByRole("listitem");

describe("le podium des planteurs", () => {
  it("montre les trois premiers dans l'ordre, avec leur nom, leur nombre d'arbres et leur profil", () => {
    renderWithIntl(<Podium planters={podiumFixture} live={false} />);

    const [first, second, third] = places();
    expect(first).toHaveTextContent("Place 1Aminata Diallo128 arbres");
    expect(second).toHaveTextContent("Place 2Moussa Sarr96 arbres");
    expect(third).toHaveTextContent("Place 3Fatou Ndiaye61 arbres");
    expect(within(first!).getByRole("link")).toHaveAttribute("href", `profil-${aminata.id}`);
    expect(within(first!).getByRole("link")).toHaveAttribute("data-prefetch", "false");
  });

  it("met le premier au milieu à l'écran, sans changer l'ordre de lecture", () => {
    renderWithIntl(<Podium planters={podiumFixture} live={false} />);

    expect(places().map((place) => place.className.match(/order-\d/)?.[0])).toEqual(["order-2", "order-1", "order-3"]);
  });

  it("met la photo de chacun sur sa marche, sans la relire aux lecteurs d'écran", () => {
    renderWithIntl(<Podium planters={podiumFixture} live={false} />);

    expect(places().map((place) => place.querySelector("img")!.getAttribute("src"))).toEqual(
      podiumFixture.map((planter) => planter.avatar),
    );
    for (const place of places()) expect(place.querySelector("img")!.closest("[aria-hidden]")).not.toBeNull();
  });

  it("donne le même rang aux ex æquo", () => {
    renderWithIntl(<Podium planters={[aminata, { ...moussa, trees: aminata.trees }, fatou]} live={false} />);

    expect(places().map((place) => place.getAttribute("data-podium-rank"))).toEqual(["1", "1", "3"]);
  });

  it("garde les places libres visibles, sans lien, et invite à planter", () => {
    renderWithIntl(<Podium planters={[{ ...aminata, trees: 1 }]} live={false} />);

    const [first, second, third] = places();
    expect(first).toHaveTextContent(`Aminata Diallo1 arbre`);
    for (const free of [second!, third!]) {
      expect(free).toHaveTextContent(`${t.free}${t.freeHint}`);
      expect(within(free).queryByRole("link")).toBeNull();
    }
    expect(screen.getByRole("link", { name: t.join })).toHaveAttribute("href", "/planter");
  });

  it("nomme « planteur » une personne sans nom, et montre ses initiales sans photo", () => {
    renderWithIntl(<Podium planters={[{ ...aminata, name: "", avatar: null }]} live={false} />);

    expect(places()[0]).toHaveTextContent(t.anonymous);
    expect(places()[0]!.querySelector("img")).toBeNull();
  });

  it("parle anglais", () => {
    renderWithIntl(<Podium planters={podiumFixture} live={false} />, "en");

    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(messages.en.stats.podium.title);
    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("128 trees");
  });
});

describe("la mise à jour du podium", () => {
  const answer = (data: unknown) => ({ ok: true, json: async () => ({ data }) });
  const fetchMock = vi.fn();
  const minute = () => act(() => vi.advanceTimersByTimeAsync(60_000));

  beforeEach(() => {
    vi.useFakeTimers();
    refresh.mockClear();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("redessine la page quand le classement change", async () => {
    fetchMock.mockResolvedValue(answer([moussa, aminata, fatou]));
    renderWithIntl(<Podium planters={podiumFixture} live />);
    await minute();

    expect(fetchMock).toHaveBeenCalledExactlyOnceWith("/api/statistics/podium");
    expect(refresh).toHaveBeenCalledOnce();
  });

  it.each([
    ["rien ne change", () => answer(podiumFixture)],
    ["la réponse est illisible", () => answer([{ surprise: true }])],
    ["le serveur refuse", () => ({ ok: false, json: async () => ({ error: { code: "RATE_LIMITED" } }) })],
  ])("ne redessine rien quand %s", async (_, response) => {
    fetchMock.mockResolvedValue(response());
    renderWithIntl(<Podium planters={podiumFixture} live />);
    await minute();

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("ne demande rien sur l'aperçu à valeurs fixes", async () => {
    renderWithIntl(<Podium planters={podiumFixture} live={false} />);
    await minute();

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
