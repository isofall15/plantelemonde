// La carte à l'écran, sans Leaflet : un faux fond de carte rend les marqueurs en boutons et note les ordres reçus.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { MapViewProps } from "@/components/map/map-view";
import { countryBounds } from "@/constants/country-bounds";
import * as client from "@/lib/map/client";
import { MapRequestError } from "@/lib/map/client";
import { STORAGE_KEY } from "@/lib/utils/data-saver";
import type { Box, LatestTree, MapTree, MapView } from "@/lib/map/types";

import { messages, renderWithIntl } from "../helpers/render-with-intl";

const t = messages.fr.map;
const map = vi.hoisted(() => ({ props: null as MapViewProps | null }));
const locate = vi.hoisted(() => vi.fn());

vi.mock("@/components/map/lazy-map-view", () => ({
  LazyMapView: (props: MapViewProps) => {
    useEffect(() => {
      map.props = props;
    });
    return (
      <div data-testid="fond" aria-label={props.label}>
        {props.markers.map((marker) => (
          <button key={marker.key} type="button" onClick={() => props.onActivate?.(marker)}>
            {props.titleOf?.(marker)}
          </button>
        ))}
      </div>
    );
  },
}));
vi.mock("@/lib/geolocation/browser-position", () => ({ currentPosition: locate }));
vi.mock("@/lib/map/client", async (importOriginal) => ({
  ...(await importOriginal<typeof client>()),
  fetchView: vi.fn(),
  fetchTree: vi.fn(),
  fetchCities: vi.fn(),
  fetchPlaces: vi.fn(),
  fetchCountries: vi.fn(),
  fetchTreeTypes: vi.fn(),
}));

const { MapExplorer } = await import("@/components/map/map-explorer");

const api = vi.mocked(client);
const world: Box = [-60, -30, 60, 50];
const id = "0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a11";
const second = "0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a12";
const latest: LatestTree[] = [[id, 4, null, "SN", "Kafountine", "2026-12-10"]];
const groups: MapView = {
  mode: "cells",
  total: 94,
  items: [
    [-16, 13, 82],
    [-8, 12, 12],
  ],
  latest,
};
const points = (...ids: string[]): MapView => ({
  mode: "points",
  total: ids.length,
  items: ids.map((tree) => [tree, -16.74, 12.92]),
  latest,
});
const tree: MapTree = {
  id,
  treeType: 4,
  other: null,
  country: "SN",
  city: "Kafountine",
  plantedOn: "2026-12-10",
  message: "Pour ma fille",
  planter: "Awa Diatta",
  planterId: "2f1c9d0e-3b5a-4c7d-8e9f-0a1b2c3d4e5f",
  photo: { src: "https://fichiers.test/a-480.webp", width: 480, height: 360 },
};

async function open(view: MapView = groups, at: { box: Box; zoom: number } = { box: world, zoom: 3 }) {
  api.fetchView.mockResolvedValue(view);
  const rendered = renderWithIntl(<MapExplorer />);
  act(() => map.props!.onMove(at.box, at.zoom));
  await waitFor(() => expect(rendered.container.querySelector("[data-map]")).toHaveAttribute("data-map-status", "ready"));
  return rendered;
}

const queries = () => api.fetchView.mock.calls.map(([query]) => new URLSearchParams(query));

beforeEach(() => {
  api.fetchCountries.mockResolvedValue({
    countries: [
      { code: "SN", name: "Sénégal", continent: "AF" },
      { code: "BR", name: "Brésil", continent: "SA" },
    ],
    continents: { AF: "Afrique", SA: "Amérique du Sud" },
  } as Awaited<ReturnType<typeof client.fetchCountries>>);
  api.fetchTreeTypes.mockResolvedValue([{ id: 4, name: "Manguier" }] as Awaited<ReturnType<typeof client.fetchTreeTypes>>);
  api.fetchCities.mockResolvedValue([]);
  api.fetchPlaces.mockResolvedValue([]);
  api.fetchTree.mockResolvedValue(tree);
});

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
  map.props = null;
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("les arbres", () => {
  it("ne sont demandés qu'une fois que la carte dit ce qu'elle montre", async () => {
    renderWithIntl(<MapExplorer />);

    await new Promise((done) => setTimeout(done, 400));

    expect(api.fetchView).not.toHaveBeenCalled();
  });

  it("sont annoncés par leur nombre", async () => {
    await open();

    expect(screen.getByText("94 arbres dans cette zone")).toBeInTheDocument();
  });

  it("apparaissent en groupes, avec ce que fait un appui", async () => {
    await open();

    expect(screen.getByRole("button", { name: "82 arbres ici. Zoomer" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "12 arbres ici. Zoomer" })).toBeInTheDocument();
  });

  it("un appui sur un groupe rapproche la carte de deux crans, sur lui", async () => {
    await open();

    fireEvent.click(screen.getByRole("button", { name: "82 arbres ici. Zoomer" }));

    expect(map.props!.command).toMatchObject({ kind: "point", latitude: 13, longitude: -16, zoom: 5 });
  });

  it("disent quand ils ne sont pas tous affichés", async () => {
    await open({ ...points(id), total: 512 } as MapView, { box: [-17, 12, -16, 13], zoom: 13 });

    expect(screen.getByText("Seuls les 1 arbres les plus récents sont affichés. Zoomez pour voir les autres.")).toBeInTheDocument();
  });

  it("un échec laisse un message et un bouton pour réessayer", async () => {
    api.fetchView.mockRejectedValueOnce(new MapRequestError(500)).mockResolvedValue(groups);
    renderWithIntl(<MapExplorer />);
    act(() => map.props!.onMove(world, 3));

    await userEvent.click(await screen.findByRole("button", { name: t.error.retry }));

    expect(await screen.findByText("94 arbres dans cette zone")).toBeInTheDocument();
    expect(screen.queryByText(t.error.title)).not.toBeInTheDocument();
  });
});

describe("les commandes de zoom", () => {
  it.each([
    [t.zoomIn, 1],
    [t.zoomOut, -1],
  ])("« %s » donne l'ordre à la carte", async (name, delta) => {
    await open();

    await userEvent.click(screen.getByRole("button", { name }));

    expect(map.props!.command).toMatchObject({ kind: "zoom", delta });
  });

  it("le même ordre donné deux fois reste deux ordres", async () => {
    await open();

    await userEvent.click(screen.getByRole("button", { name: t.zoomIn }));
    const first = map.props!.command;
    await userEvent.click(screen.getByRole("button", { name: t.zoomIn }));

    expect(map.props!.command!.id).not.toBe(first!.id);
  });
});

describe("les dernières plantations", () => {
  it("sont listées avec leur arbre, leur lieu et leur date", async () => {
    await open();

    const list = screen.getByRole("region", { name: t.latest.title });
    expect(await within(list).findByRole("button", { name: /Manguier.*Kafountine, Sénégal · 10 décembre 2026/ })).toBeInTheDocument();
  });

  it("le disent quand il n'y en a aucune", async () => {
    await open({ mode: "cells", total: 0, items: [], latest: [] });

    expect(screen.getByText(t.latest.empty)).toBeInTheDocument();
    expect(screen.getByText("Aucun arbre dans cette zone")).toBeInTheDocument();
  });

  it("ouvrent la fiche de l'arbre, puis rendent le focus à la fermeture", async () => {
    await open();
    const entry = within(screen.getByRole("region", { name: t.latest.title })).getByRole("button");

    entry.focus();
    await userEvent.keyboard("{Enter}");
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(entry).toHaveFocus();
  });
});

describe("la fiche d'un arbre", () => {
  const see = async (view: MapView = points(id)) => {
    await open(view, { box: [-17, 12, -16, 13], zoom: 13 });
    const count = view.items.length;
    await userEvent.click(screen.getByRole("button", { name: count > 1 ? `Voir les ${count} arbres plantés ici` : t.marker.tree }));
    return screen.findByRole("dialog");
  };

  it("n'est demandée qu'à l'ouverture", async () => {
    await open(points(id), { box: [-17, 12, -16, 13], zoom: 13 });
    expect(api.fetchTree).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: t.marker.tree }));

    expect(api.fetchTree).toHaveBeenCalledExactlyOnceWith(id, expect.any(AbortSignal));
  });

  it("montre la photo, l'arbre, le planteur, le lieu, la date et le message", async () => {
    const dialog = await see();

    expect(await within(dialog).findByRole("heading", { name: "Manguier" })).toBeInTheDocument();
    expect(within(dialog).getByRole("img", { name: t.tree.photo.replace("{name}", "Manguier") })).toHaveAttribute("src", tree.photo!.src);
    for (const text of ["Awa Diatta", "Kafountine, Sénégal", "10 décembre 2026", "Pour ma fille"]) {
      expect(within(dialog).getByText(text)).toBeInTheDocument();
    }
  });

  it("mène du nom du planteur à son profil public", async () => {
    const dialog = await see();

    expect(await within(dialog).findByRole("link", { name: "Awa Diatta" })).toHaveAttribute(
      "href",
      "/fr/profil/2f1c9d0e-3b5a-4c7d-8e9f-0a1b2c3d4e5f",
    );
  });

  it("sans planteur connu, ne propose aucun lien", async () => {
    api.fetchTree.mockResolvedValue({ ...tree, planter: null, planterId: null });

    const dialog = await see();

    expect(await within(dialog).findByText(t.tree.anonymous)).toBeInTheDocument();
    expect(within(dialog).queryByRole("link")).not.toBeInTheDocument();
  });

  it("affiche un message écrit en HTML comme du texte", async () => {
    api.fetchTree.mockResolvedValue({ ...tree, message: '<img src=x onerror="alert(1)"><b>gras</b>', photo: null });

    const dialog = await see();

    expect(await within(dialog).findByText('<img src=x onerror="alert(1)"><b>gras</b>')).toBeInTheDocument();
    expect(dialog.querySelector("img, b")).toBeNull();
  });

  it("sans compte ni message, ne montre ni nom ni ligne vide", async () => {
    api.fetchTree.mockResolvedValue({ ...tree, planter: null, planterId: null, message: null });

    const dialog = await see();

    expect(await within(dialog).findByText(t.tree.anonymous)).toBeInTheDocument();
    expect(within(dialog).queryByText(t.tree.message)).not.toBeInTheDocument();
  });

  it("prévient quand l'arbre a été retiré", async () => {
    api.fetchTree.mockRejectedValue(new MapRequestError(404));

    const dialog = await see();

    expect(await within(dialog).findByText(t.tree.gone)).toBeInTheDocument();
  });

  it("propose de réessayer après un échec", async () => {
    api.fetchTree.mockRejectedValueOnce(new TypeError("réseau")).mockResolvedValue(tree);

    const dialog = await see();
    await userEvent.click(await within(dialog).findByRole("button", { name: t.error.retry }));

    expect(await within(dialog).findByText("Awa Diatta")).toBeInTheDocument();
  });

  it("se ferme avec son bouton", async () => {
    const dialog = await see();

    await userEvent.click(within(dialog).getByRole("button", { name: t.tree.close }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("feuillette les arbres plantés au même endroit", async () => {
    api.fetchTree.mockImplementation(async (asked) => ({ ...tree, id: asked, planter: asked === id ? "Awa Diatta" : "Moussa Sané" }));

    const dialog = await see(points(id, second));
    expect(await within(dialog).findByText("Awa Diatta")).toBeInTheDocument();
    expect(within(dialog).getByText("Arbre 1 sur 2")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: t.tree.previous })).toBeDisabled();

    await userEvent.click(within(dialog).getByRole("button", { name: t.tree.next }));

    expect(await within(dialog).findByText("Moussa Sané")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: t.tree.next })).toBeDisabled();
    await userEvent.click(within(dialog).getByRole("button", { name: t.tree.previous }));
    expect(await within(dialog).findByText("Awa Diatta")).toBeInTheDocument();
  });
});

describe("le mode économie de données", () => {
  const toggle = () => screen.getByRole("switch", { name: t.saver.label });

  it("est éteint par défaut", async () => {
    await open();

    expect(toggle()).not.toBeChecked();
    expect(map.props!.saver).toBe(false);
  });

  it("allège la carte et la requête, et le choix est retenu", async () => {
    await open();

    await userEvent.click(toggle());

    expect(map.props!.saver).toBe(true);
    expect(localStorage.getItem(STORAGE_KEY)).toBe("on");
    await waitFor(() => expect(queries().at(-1)!.get("saver")).toBe("1"));
  });

  it("ne demande pas la photo d'une fiche", async () => {
    localStorage.setItem(STORAGE_KEY, "on");
    await open();

    await userEvent.click(within(screen.getByRole("region", { name: t.latest.title })).getByRole("button"));

    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("Awa Diatta")).toBeInTheDocument();
    expect(dialog.querySelector("img")).toBeNull();
  });

  it("s'allume seul sur une connexion faible", async () => {
    Object.defineProperty(navigator, "connection", { configurable: true, value: { saveData: true } });
    try {
      await open();

      expect(toggle()).toBeChecked();
    } finally {
      Reflect.deleteProperty(navigator, "connection");
    }
  });
});

describe("hors connexion", () => {
  it("un bandeau le dit, et les arbres déjà vus restent", async () => {
    await open();
    expect(screen.queryByText(t.offline)).not.toBeInTheDocument();

    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    act(() => {
      window.dispatchEvent(new Event("offline"));
    });

    expect(await screen.findByText(t.offline)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "82 arbres ici. Zoomer" })).toBeInTheDocument();
  });
});

describe("les filtres", () => {
  it("s'inscrivent dans l'adresse et dans la requête", async () => {
    await open();
    await screen.findByRole("option", { name: "Sénégal", hidden: true });

    fireEvent.change(screen.getByLabelText(t.filters.country), { target: { value: "SN" } });
    fireEvent.change(screen.getByLabelText(t.filters.tree), { target: { value: "4" } });
    fireEvent.click(screen.getByLabelText(t.filters.recent));

    expect(window.location.search).toBe("?country=SN&tree=4&recent=1");
    expect(screen.getByText("3 filtres actifs")).toBeInTheDocument();
    await waitFor(() => expect(Object.fromEntries(queries().at(-1)!)).toMatchObject({ country: "SN", tree: "4", recent: "1" }));
  });

  it("sont repris de l'adresse au chargement", async () => {
    window.history.replaceState(null, "", "/?country=SN&recent=1");

    await open();

    expect(screen.getByLabelText(t.filters.recent)).toBeChecked();
    expect(screen.getByText("2 filtres actifs")).toBeInTheDocument();
    expect(Object.fromEntries(queries()[0]!)).toMatchObject({ country: "SN", recent: "1" });
  });

  it("un lien partagé garde son pays et son type d'arbre, même sans les listes", async () => {
    api.fetchCountries.mockRejectedValue(new MapRequestError(500));
    window.history.replaceState(null, "", "/?country=ML&tree=7");

    await open();

    expect(screen.getByLabelText(t.filters.country)).toHaveValue("ML");
    expect(screen.getByLabelText(t.filters.tree)).toHaveValue("7");
  });

  it("un continent ne propose que ses pays", async () => {
    await open();
    await screen.findByRole("option", { name: "Brésil", hidden: true });

    fireEvent.change(screen.getByLabelText(t.filters.continent), { target: { value: "AF" } });

    const names = within(screen.getByLabelText(t.filters.country)).getAllByRole("option", { hidden: true }).map((option) => option.textContent);
    expect(names).toEqual([t.filters.anyCountry, "Sénégal"]);
  });

  it("s'effacent d'un appui", async () => {
    window.history.replaceState(null, "", "/?continent=AF&recent=1");
    await open();

    fireEvent.click(screen.getByText(t.filters.reset));

    expect(window.location.search).toBe("");
    expect(screen.queryByText(t.filters.reset)).not.toBeInTheDocument();
  });
});

describe("la recherche", () => {
  const type = (text: string) => userEvent.type(screen.getByRole("searchbox", { name: t.search.label }), text);
  const submit = () => userEvent.click(screen.getByRole("button", { name: t.search.submit }));

  it("propose un pays de la liste, et y amène la carte", async () => {
    await open();
    await screen.findByRole("option", { name: "Sénégal", hidden: true });

    await type("sene");
    await userEvent.click(await screen.findByRole("button", { name: "Sénégal" }));

    expect(map.props!.command).toMatchObject({ kind: "box", box: countryBounds.SN });
    expect(screen.getByRole("searchbox")).toHaveValue("");
  });

  it("propose les villes où des arbres sont plantés", async () => {
    api.fetchCities.mockResolvedValue([["Kafountine", "SN", -16.75, 12.93]]);
    await open();

    await type("kafou");
    await userEvent.click(await screen.findByRole("button", { name: "Kafountine, Sénégal" }));

    expect(map.props!.command).toMatchObject({ kind: "point", latitude: 12.93, longitude: -16.75, zoom: 11 });
  });

  it("n'interroge le service de lieux qu'une fois la recherche validée", async () => {
    await open();

    await type("abéné");
    await new Promise((done) => setTimeout(done, 400));
    expect(api.fetchPlaces).not.toHaveBeenCalled();

    await submit();

    expect(api.fetchPlaces).toHaveBeenCalledExactlyOnceWith("abéné", "fr", expect.any(AbortSignal));
  });

  it("une lettre seule ne part nulle part", async () => {
    await open();

    await type("a");
    await submit();

    expect(api.fetchPlaces).not.toHaveBeenCalled();
  });

  it("montre les lieux trouvés avec leur source", async () => {
    api.fetchPlaces.mockResolvedValue([{ name: "Abéné, Sénégal", box: [-16.8, 12.9, -16.7, 13] }]);
    await open();

    await type("abéné");
    await submit();
    expect(await screen.findByText(t.search.credit.replace(/\s/g, " "))).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Abéné, Sénégal" }));

    expect(map.props!.command).toMatchObject({ kind: "box", box: [-16.8, 12.9, -16.7, 13] });
  });

  it("dit quand aucun lieu ne répond au nom", async () => {
    await open();

    await type("xqzw");
    await submit();

    expect(await screen.findByText(t.search.none)).toBeInTheDocument();
  });

  it("dit quand la recherche ne répond pas", async () => {
    api.fetchPlaces.mockRejectedValue(new MapRequestError(503));
    await open();

    await type("abéné");
    await submit();

    expect(await screen.findByText(t.search.error)).toBeInTheDocument();
  });
});

describe("me situer", () => {
  it("ne demande la position qu'après un appui", async () => {
    locate.mockResolvedValue({ ok: true, latitude: 12.92, longitude: -16.74 });
    await open();
    expect(locate).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: t.search.locate }));

    expect(locate).toHaveBeenCalledOnce();
    expect(map.props!.command).toMatchObject({ kind: "point", latitude: 12.92, longitude: -16.74, zoom: 11 });
  });

  it.each([
    ["denied", t.search.denied],
    ["unavailable", t.search.unavailable],
    ["timeout", t.search.unavailable],
  ])("explique un échec « %s »", async (reason, message) => {
    locate.mockResolvedValue({ ok: false, reason });
    await open();

    await userEvent.click(screen.getByRole("button", { name: t.search.locate }));

    expect(await screen.findByText(message)).toBeInTheDocument();
  });
});
