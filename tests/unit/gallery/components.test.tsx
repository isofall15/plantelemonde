// La galerie à l'écran : la carte, la grille, la recherche, les filtres, « Voir plus » et ses états.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GalleryExplorer } from "@/components/gallery/gallery-explorer";
import { GalleryFilters } from "@/components/gallery/gallery-filters";
import { GalleryGrid } from "@/components/gallery/gallery-grid";
import { GallerySearch } from "@/components/gallery/gallery-search";
import { GallerySkeleton } from "@/components/gallery/gallery-skeleton";
import { PlantationCard } from "@/components/gallery/plantation-card";
import { cardImageSizes, galleryLimits } from "@/constants/gallery";
import * as client from "@/lib/gallery/client";
import { GalleryRequestError } from "@/lib/gallery/client";
import { noFilters, type GalleryFilterValues } from "@/lib/gallery/filters";
import type { GalleryCard, GalleryPage } from "@/lib/gallery/types";
import * as mapClient from "@/lib/map/client";

import { messages, renderWithIntl } from "../helpers/render-with-intl";

vi.mock("next/navigation", () => ({
  usePathname: () => "/fr/galerie",
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({}),
  redirect: () => {},
  permanentRedirect: () => {},
}));
vi.mock("@/lib/gallery/client", async (importOriginal) => ({
  ...(await importOriginal<typeof client>()),
  fetchGallery: vi.fn(),
}));
vi.mock("@/lib/map/client", async (importOriginal) => ({
  ...(await importOriginal<typeof mapClient>()),
  fetchCountries: vi.fn(),
  fetchTreeTypes: vi.fn(),
}));

const t = messages.fr.gallery;
const api = vi.mocked(client);
const maps = vi.mocked(mapClient);

const uuid = (n: number) => `0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7${String(n).padStart(3, "0")}`;
const planterId = "0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a21";

function makeCard(n: number, extra: Partial<GalleryCard> = {}): GalleryCard {
  return {
    id: uuid(n),
    tree: `Baobab ${n}`,
    country: "Sénégal",
    city: "Kafountine",
    plantedOn: "2026-12-10",
    message: `Message ${n}`,
    planter: { id: planterId, name: "Awa Diatta", avatar: null },
    photo: {
      thumbnail: { src: `https://fichiers.test/${n}-480.webp`, width: 480 },
      medium: { src: `https://fichiers.test/${n}-960.webp`, width: 960 },
      width: 480,
      height: 360,
      color: "#2e9e65",
    },
    ...extra,
  };
}

const cards = (from: number, count: number) => Array.from({ length: count }, (_, index) => makeCard(from + index));
const page = (items: GalleryCard[], nextCursor: string | null = null): GalleryPage => ({ items, nextCursor });

beforeEach(() => {
  maps.fetchCountries.mockResolvedValue({ countries: [], continents: {} });
  maps.fetchTreeTypes.mockResolvedValue([]);
});

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});

describe("PlantationCard", () => {
  const render = (card: GalleryCard, priority = false) => renderWithIntl(<PlantationCard card={card} priority={priority} />);

  it("sans auteur ni compteurs, ne garde pas sous le message un bloc vide et son espacement", () => {
    render(makeCard(1, { planter: null }));
    const message = screen.getByText("Message 1");

    expect(message.parentElement!.lastElementChild).toBe(message);
  });

  it("montre la photo avec ses deux variantes, la largeur choisie par la grille et un texte alternatif", () => {
    render(makeCard(1));
    const image = screen.getByRole("img", { name: "Photo de l’arbre\u00a0: Baobab 1, Kafountine, Sénégal" });

    expect(image).toHaveAttribute("src", "https://fichiers.test/1-480.webp");
    expect(image).toHaveAttribute("srcset", "https://fichiers.test/1-480.webp 480w, https://fichiers.test/1-960.webp 960w");
    expect(image).toHaveAttribute("sizes", cardImageSizes);
    expect([image.getAttribute("width"), image.getAttribute("height")]).toEqual(["480", "360"]);
  });

  it("garde le cadre 4/3 aux coins de 16 px, avec la couleur dominante en attendant l'image", () => {
    render(makeCard(1));
    const frame = screen.getByRole("img", { name: /Photo de l’arbre/ }).parentElement!;

    expect(frame).toHaveClass("aspect-4/3");
    expect(frame).toHaveStyle({ backgroundColor: "#2e9e65" });
  });

  it("charge en différé, sauf la photo prioritaire", () => {
    const { unmount } = render(makeCard(1));
    expect(screen.getByRole("img", { name: /Photo de l’arbre/ })).toHaveAttribute("loading", "lazy");
    unmount();

    render(makeCard(1), true);
    const image = screen.getByRole("img", { name: /Photo de l’arbre/ });
    expect(image).toHaveAttribute("loading", "eager");
    expect(image).toHaveAttribute("fetchpriority", "high");
  });

  it("donne l'espèce, le lieu, la date et le message", () => {
    render(makeCard(1));

    expect(screen.getByRole("heading", { level: 3, name: "Baobab 1" })).toBeInTheDocument();
    expect(screen.getByText("Kafountine, Sénégal")).toBeInTheDocument();
    expect(screen.getByText("10 décembre 2026")).toHaveAttribute("datetime", "2026-12-10");
    expect(screen.getByText("Message 1")).toHaveClass("line-clamp-4");
  });

  it("ne montre ni lieu vide ni message absent", () => {
    render(makeCard(1, { city: null, message: null }));

    expect(screen.getByText("Sénégal")).toBeInTheDocument();
    expect(screen.queryByText("Message 1")).not.toBeInTheDocument();
  });

  it("mène au profil du planteur, seul lien de la carte", () => {
    render(makeCard(1));
    const link = screen.getByRole("link", { name: "Awa Diatta" });

    expect(link).toHaveAttribute("href", `/fr/profil/${planterId}`);
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("nomme le lien d'après le texte visible, l'avatar étant décoratif", () => {
    render(makeCard(1));
    const link = screen.getByRole("link");

    expect(link).not.toHaveAttribute("aria-label");
    expect(link).toHaveAccessibleName("Awa Diatta");
    expect(link.querySelector("[aria-hidden]")).not.toBeNull();
  });

  it("écrit « Un planteur » quand le compte n'a pas de nom, et n'a pas de lien sans compte", () => {
    const { unmount } = render(makeCard(1, { planter: { id: planterId, name: "", avatar: null } }));
    expect(screen.getByRole("link", { name: t.card.anonymous })).toBeInTheDocument();
    unmount();

    render(makeCard(1, { planter: null }));
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("n'affiche ni compteur ni bouton social : les commentaires et les réactions viendront plus tard", () => {
    render(makeCard(1));

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/commentaire|réaction|j’aime|like/i);
  });

  it("échappe le texte venu des personnes", () => {
    render(makeCard(1, { message: '<img src=x onerror="alert(1)"> <b>gras</b>', tree: "<script>x</script>" }));

    expect(document.querySelector("script")).toBeNull();
    expect(document.querySelectorAll("img")).toHaveLength(1);
    expect(screen.getByText(/<img src=x/)).toBeInTheDocument();
  });
});

describe("GalleryGrid", () => {
  it("compte une colonne sous 768 px, puis 2, 3 et 4", () => {
    renderWithIntl(<GalleryGrid cards={cards(1, 4)} />);
    const grid = document.querySelector("[data-gallery-grid]")!;

    expect(grid).toHaveClass("grid-cols-1", "md:grid-cols-2", "lg:grid-cols-3", "xl:grid-cols-4");
    expect(grid.querySelectorAll("[data-gallery-card]")).toHaveLength(4);
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
  });

  it("donne la priorité à la première photo de la première page, à elle seule", () => {
    renderWithIntl(<GalleryGrid cards={cards(1, 4)} priority />);
    const images = screen.getAllByRole("img", { name: /Photo de l’arbre/ });

    expect(images.map((image) => image.getAttribute("loading"))).toEqual(["eager", "lazy", "lazy", "lazy"]);
  });

  it("charge toutes les photos en différé hors première page", () => {
    renderWithIntl(<GalleryGrid cards={cards(1, 3)} />);

    for (const image of screen.getAllByRole("img", { name: /Photo de l’arbre/ })) {
      expect(image).toHaveAttribute("loading", "lazy");
    }
  });
});

describe("GallerySkeleton", () => {
  it("annonce le chargement et cache ses cartes aux lecteurs d'écran", () => {
    renderWithIntl(<GallerySkeleton />);

    expect(screen.getByRole("status", { name: t.loading })).toBeInTheDocument();
    expect(document.querySelector("ul")).toHaveAttribute("aria-hidden", "true");
  });
});

describe("GallerySearch", () => {
  const onChange = vi.fn();
  const setup = (value: GalleryFilterValues = noFilters) => renderWithIntl(<GallerySearch value={value} onChange={onChange} />);

  it("lance la recherche à la validation, sans espaces en trop", async () => {
    setup();

    await userEvent.type(screen.getByRole("searchbox", { name: t.search.label }), "  baobab   rouge {Enter}");

    expect(onChange).toHaveBeenCalledExactlyOnceWith({ ...noFilters, q: "baobab rouge" });
  });

  it("garde les autres filtres", async () => {
    setup({ ...noFilters, country: "SN", sort: "old" });

    await userEvent.type(screen.getByRole("searchbox"), "baobab{Enter}");

    expect(onChange).toHaveBeenCalledExactlyOnceWith({ ...noFilters, country: "SN", sort: "old", q: "baobab" });
  });

  it("ne lance pas une recherche d'une seule lettre", async () => {
    setup();

    await userEvent.type(screen.getByRole("searchbox"), "b{Enter}");

    expect(onChange).not.toHaveBeenCalled();
  });

  it("efface la recherche quand le champ est vidé", async () => {
    setup({ ...noFilters, q: "baobab" });

    await userEvent.clear(screen.getByRole("searchbox"));
    await userEvent.click(screen.getByRole("button", { name: t.search.submit }));

    expect(onChange).toHaveBeenCalledExactlyOnceWith({ ...noFilters, q: "" });
  });

  it("montre la recherche de l'adresse, et se met à jour quand elle change", () => {
    const { rerender } = setup({ ...noFilters, q: "baobab" });
    expect(screen.getByRole("searchbox")).toHaveValue("baobab");

    rerender(
      <NextIntlClientProvider locale="fr" messages={messages.fr} timeZone="UTC">
        <GallerySearch value={noFilters} onChange={onChange} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("searchbox")).toHaveValue("");
  });

  it("propose en exemple le village de la plateforme, Diannah", () => {
    setup();

    expect(screen.getByRole("searchbox")).toHaveAttribute("placeholder", "Baobab, Sénégal, Diannah…");
  });

  it("limite la saisie à la longueur permise", () => {
    setup();

    expect(screen.getByRole("searchbox")).toHaveAttribute("maxlength", String(galleryLimits.searchMax));
    expect(screen.getByRole("search")).toBeInTheDocument();
  });
});

describe("GalleryFilters", () => {
  const references = {
    countries: [
      { code: "SN", name: "Sénégal", continent: "AF" },
      { code: "FR", name: "France", continent: "EU" },
    ],
    continents: { AF: "Afrique", EU: "Europe" },
    trees: [{ id: 4, name: "Baobab" }],
  };
  const onChange = vi.fn();
  const onOpen = vi.fn();
  const setup = (value: GalleryFilterValues = noFilters) =>
    renderWithIntl(<GalleryFilters value={value} onChange={onChange} onOpen={onOpen} references={references as never} />);

  it("est replié au départ, et signale sa première ouverture", async () => {
    setup();
    const panel = document.querySelector("details")!;
    expect(panel).not.toHaveAttribute("open");

    await userEvent.click(screen.getByText(t.filters.title));

    await waitFor(() => expect(onOpen).toHaveBeenCalled());
  });

  it("propose continent, pays, espèce et ordre", () => {
    setup();

    for (const label of [t.filters.continent, t.filters.country, t.filters.tree, t.filters.sort]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
    expect(screen.getByLabelText(t.filters.tree)).toHaveTextContent("Baobab");
  });

  it("change l'ordre", async () => {
    setup();

    await userEvent.selectOptions(screen.getByLabelText(t.filters.sort), "old");

    expect(onChange).toHaveBeenCalledExactlyOnceWith({ ...noFilters, sort: "old" });
  });

  it("choisit un pays, une espèce et un continent", async () => {
    setup();

    await userEvent.selectOptions(screen.getByLabelText(t.filters.country), "SN");
    await userEvent.selectOptions(screen.getByLabelText(t.filters.tree), "4");
    await userEvent.selectOptions(screen.getByLabelText(t.filters.continent), "EU");

    expect(onChange.mock.calls.map(([value]) => value)).toEqual([
      { ...noFilters, country: "SN" },
      { ...noFilters, tree: 4 },
      { ...noFilters, continent: "EU" },
    ]);
  });

  it("compte les filtres posés, et les efface d'un geste", async () => {
    setup({ ...noFilters, country: "SN", q: "baobab", sort: "old" });

    expect(screen.getByText("3 filtres actifs")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: t.filters.reset }));

    expect(onChange).toHaveBeenCalledExactlyOnceWith(noFilters);
  });

  it("n'offre pas d'effacer quand rien n'est filtré", () => {
    setup();

    expect(screen.queryByRole("button", { name: t.filters.reset })).not.toBeInTheDocument();
    expect(screen.queryByText(/filtre actif|filtres actifs/)).not.toBeInTheDocument();
  });
});

describe("GalleryExplorer", () => {
  const server = (count: number) => (
    <GalleryGrid cards={cards(1, count)} priority />
  );
  const open = (search = "", serverCursor: string | null = "curseur-1", nextPage: number | null = 2) => {
    window.history.replaceState(null, "", `/fr/galerie${search}`);
    return renderWithIntl(
      <GalleryExplorer serverCursor={serverCursor} nextPage={nextPage}>
        {server(3)}
      </GalleryExplorer>,
    );
  };
  const more = () => document.querySelector<HTMLElement>("[data-gallery-more]");

  describe("sans filtre", () => {
    it("montre la page du serveur, sans rien demander au réseau", () => {
      open();

      expect(screen.getAllByRole("listitem")).toHaveLength(3);
      expect(api.fetchGallery).not.toHaveBeenCalled();
      expect(maps.fetchCountries).not.toHaveBeenCalled();
    });

    it("propose « Voir plus » comme un lien vers la page suivante, suivi par les moteurs de recherche", () => {
      open();

      expect(more()).toHaveAttribute("href", "/fr/galerie/page/2");
      expect(more()).toHaveAttribute("rel", "next");
      expect(more()).toHaveTextContent(t.more.label);
    });

    it("n'en propose pas quand il n'y a plus d'arbres", () => {
      open("", null, null);

      expect(more()).toBeNull();
    });

    it("charge la suite sans quitter la page, l'ajoute à la suite et la fait lire", async () => {
      api.fetchGallery.mockResolvedValue(page(cards(4, 2), "curseur-2"));
      open();

      await userEvent.click(more()!);

      await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(5));
      expect(api.fetchGallery).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ query: "", locale: "fr", cursor: "curseur-1", planter: undefined }),
      );
      expect(screen.getByText("2 arbres de plus affichés")).toBeInTheDocument();
      // La première carte ajoutée prend le focus : le clavier reprend là où la page s'est allongée.
      expect(document.activeElement).toBe(document.querySelectorAll("[data-gallery-card]")[3]);
    });

    it("devient un bouton une fois la page allongée, tant qu'il reste des arbres", async () => {
      api.fetchGallery.mockResolvedValue(page(cards(4, 2), "curseur-2"));
      open();

      await userEvent.click(more()!);

      await waitFor(() => expect(more()!.tagName).toBe("BUTTON"));
      api.fetchGallery.mockResolvedValue(page(cards(6, 1), null));
      await userEvent.click(more()!);
      await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(6));
      expect(api.fetchGallery).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: "curseur-2" }));
      expect(more()).toBeNull();
    });

    it("laisse le navigateur suivre le lien quand la personne l'ouvre ailleurs", () => {
      open();

      const followed = fireEvent.click(more()!, { ctrlKey: true });

      expect(followed).toBe(true);
      expect(api.fetchGallery).not.toHaveBeenCalled();
    });

    it("dit l'échec, et redemande la même page au clic sur « Réessayer »", async () => {
      api.fetchGallery.mockRejectedValueOnce(new GalleryRequestError(500));
      open();

      await userEvent.click(more()!);
      expect(await screen.findByRole("alert")).toHaveTextContent(t.error.title);
      expect(more()).toBeNull();

      api.fetchGallery.mockResolvedValue(page(cards(4, 2), null));
      await userEvent.click(screen.getByRole("button", { name: t.error.retry }));

      await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(5));
      expect(api.fetchGallery.mock.calls.map(([options]) => options.cursor)).toEqual(["curseur-1", "curseur-1"]);
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("ne lance qu'une requête à la fois", async () => {
      api.fetchGallery.mockReturnValue(new Promise(() => {}));
      open();

      await userEvent.click(more()!);
      await userEvent.click(more()!);

      expect(api.fetchGallery).toHaveBeenCalledOnce();
    });

    it("prévient quand il n'y a plus de réseau", () => {
      vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
      open();

      act(() => void window.dispatchEvent(new Event("offline")));

      expect(screen.getByText(t.offline)).toBeInTheDocument();
      // Ce qui était chargé reste affiché.
      expect(screen.getAllByRole("listitem")).toHaveLength(3);
    });
  });

  describe("avec des filtres dans l'adresse", () => {
    it("demande la sélection au serveur, à la place de la page préparée, et la montre", async () => {
      api.fetchGallery.mockResolvedValue(page(cards(10, 2), "curseur-9"));
      open("?country=SN&sort=old");

      expect(screen.getByRole("status", { name: t.loading })).toBeInTheDocument();
      await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(2));
      expect(screen.getByText("Baobab 10")).toBeInTheDocument();
      expect(screen.queryByText("Baobab 1")).not.toBeInTheDocument();
      expect(api.fetchGallery).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ query: "country=SN&sort=old", locale: "fr", cursor: null }),
      );
    });

    it("propose alors « Voir plus » en bouton, qui continue la même sélection", async () => {
      api.fetchGallery.mockResolvedValueOnce(page(cards(10, 2), "curseur-9"));
      open("?country=SN");
      await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(2));
      expect(more()!.tagName).toBe("BUTTON");

      api.fetchGallery.mockResolvedValueOnce(page(cards(12, 1), null));
      await userEvent.click(more()!);

      await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(3));
      expect(api.fetchGallery).toHaveBeenLastCalledWith(
        expect.objectContaining({ query: "country=SN", cursor: "curseur-9" }),
      );
    });

    it("dit qu'aucun arbre ne correspond, au lieu d'une page vide", async () => {
      api.fetchGallery.mockResolvedValue(page([], null));
      open("?q=zzzz");

      expect(await screen.findByRole("heading", { name: t.empty.filtered.title })).toBeInTheDocument();
      expect(screen.getByText(t.empty.filtered.description)).toBeInTheDocument();
      expect(more()).toBeNull();
    });

    it("dit l'échec de la première page, et la redemande", async () => {
      api.fetchGallery.mockRejectedValueOnce(new GalleryRequestError(429));
      open("?country=SN");
      expect(await screen.findByRole("alert")).toHaveTextContent(t.error.title);

      api.fetchGallery.mockResolvedValue(page(cards(10, 2), null));
      await userEvent.click(screen.getByRole("button", { name: t.error.retry }));

      await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(2));
      expect(api.fetchGallery.mock.calls.map(([options]) => options.cursor)).toEqual([null, null]);
    });

    it("jette la réponse d'une sélection que la personne a quittée", async () => {
      let answerOld!: (value: GalleryPage) => void;
      api.fetchGallery
        .mockReturnValueOnce(new Promise((resolve) => (answerOld = resolve)))
        .mockResolvedValueOnce(page(cards(20, 1), null));
      open("?country=SN");

      // La personne change de pays avant la réponse.
      await userEvent.type(screen.getByRole("searchbox"), "baobab{Enter}");
      await waitFor(() => expect(screen.getByText("Baobab 20")).toBeInTheDocument());
      await act(async () => answerOld(page(cards(30, 5), null)));

      expect(screen.getAllByRole("listitem")).toHaveLength(1);
      expect(screen.queryByText("Baobab 30")).not.toBeInTheDocument();
      expect(api.fetchGallery.mock.calls[0]![0].signal?.aborted).toBe(true);
    });

    it("revient à la page préparée quand les filtres sont effacés", async () => {
      api.fetchGallery.mockResolvedValue(page(cards(10, 2), null));
      open("?country=SN");
      await waitFor(() => expect(screen.getByText("Baobab 10")).toBeInTheDocument());

      await userEvent.click(screen.getByRole("button", { name: t.filters.reset }));

      await waitFor(() => expect(screen.getByText("Baobab 1")).toBeInTheDocument());
      expect(screen.queryByText("Baobab 10")).not.toBeInTheDocument();
      expect(window.location.search).toBe("");
    });
  });

  describe("l'adresse", () => {
    it("reçoit la recherche, sans ajouter d'entrée à l'historique", async () => {
      api.fetchGallery.mockResolvedValue(page(cards(10, 1), null));
      const history = window.history.length;
      open();

      await userEvent.type(screen.getByRole("searchbox"), "baobab{Enter}");

      expect(window.location.search).toBe("?q=baobab");
      expect(window.history.length).toBe(history);
      await waitFor(() => expect(api.fetchGallery).toHaveBeenCalledWith(expect.objectContaining({ query: "q=baobab" })));
    });

    it("suit le bouton « précédent » du navigateur", async () => {
      api.fetchGallery.mockResolvedValue(page(cards(10, 1), null));
      open("?country=SN");
      await waitFor(() => expect(screen.getByText("Baobab 10")).toBeInTheDocument());

      act(() => {
        window.history.replaceState(null, "", "/fr/galerie");
        window.dispatchEvent(new PopStateEvent("popstate"));
      });

      await waitFor(() => expect(screen.getByText("Baobab 1")).toBeInTheDocument());
    });

    it("ne demande les listes de pays et d'espèces qu'à l'ouverture des filtres", async () => {
      open();
      expect(maps.fetchCountries).not.toHaveBeenCalled();

      await userEvent.click(screen.getByText(t.filters.title));

      await waitFor(() => expect(maps.fetchCountries).toHaveBeenCalledOnce());
      expect(maps.fetchTreeTypes).toHaveBeenCalledOnce();
    });
  });
});

describe("les listes d'arbres d'un profil", () => {
  it("demandent la suite des arbres de cette personne seulement", async () => {
    const { GalleryFeed } = await import("@/components/gallery/gallery-feed");
    api.fetchGallery.mockResolvedValue(page(cards(4, 1), null));
    renderWithIntl(
      <GalleryFeed serverCursor="curseur-1" nextPage={null} planter={planterId}>
        <GalleryGrid cards={cards(1, 3)} />
      </GalleryFeed>,
    );
    const button = document.querySelector<HTMLElement>("[data-gallery-more]")!;

    // Pas de page numérotée pour un profil : « Voir plus » est un bouton.
    expect(button.tagName).toBe("BUTTON");
    await userEvent.click(button);

    await waitFor(() => expect(within(document.body).getAllByRole("listitem")).toHaveLength(4));
    expect(api.fetchGallery).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ planter: planterId, cursor: "curseur-1", query: "" }),
    );
  });
});
