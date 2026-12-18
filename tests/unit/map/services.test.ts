// @vitest-environment node
// Les services de la carte, sans base ni réseau : ce qu'ils demandent, ce qu'ils rendent, et comment ils refusent.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mapLimits } from "@/constants/map";
import type { MapViewQuery } from "@/lib/validations/map";

const rpc = vi.hoisted(() => vi.fn());
const row = vi.hoisted(() => vi.fn());
const consume = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabase/public", () => ({
  createPublicSupabase: () => ({
    rpc: (name: string, args: unknown) => ({ abortSignal: async () => rpc(name, args) }),
    from: (table: string) => {
      const query = {
        select: () => query,
        eq: (_column: string, id: string) => {
          row.mock.calls.push([table, id]);
          return query;
        },
        limit: () => query,
        abortSignal: () => query,
        maybeSingle: async () => row(),
      };
      return query;
    },
    storage: {
      from: (bucket: string) => ({
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://fichiers.test/${bucket}/${path}` } }),
      }),
    },
  }),
}));
vi.mock("@/services/security/rate-limit-store", () => ({ consumeRateLimit: consume }));
vi.mock("@/lib/env", () => ({ getPublicEnv: () => ({ NEXT_PUBLIC_SITE_URL: "https://site.test" }) }));

const { readMapTree, readMapView, searchCities } = await import("@/services/map/read");
const { searchPlaces } = await import("@/services/map/places");

const id = "0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a11";
const query: MapViewQuery = { bbox: [-18, 12, -11, 17], zoom: 6 };
const cells = { mode: "cells", total: 3, items: [[-16.7, 12.9, 3]], latest: [[id, 4, null, "SN", "Kafountine", "2026-12-10"]] };

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  rpc.mockReset();
  row.mockReset();
  consume.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("les arbres d'une emprise", () => {
  it("sont demandés à la fonction de la base, avec l'emprise et le zoom", async () => {
    rpc.mockResolvedValue({ data: cells, error: null });

    await expect(readMapView(query)).resolves.toEqual(cells);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("plantations_in_bbox", {
      min_lon: -18,
      min_lat: 12,
      max_lon: -11,
      max_lat: 17,
      zoom: 6,
      filters: {},
      max_results: mapLimits.maxResults,
    });
  });

  it("portent les filtres demandés", async () => {
    rpc.mockResolvedValue({ data: cells, error: null });

    await readMapView({ ...query, country: "SN", continent: "AF", tree: 4, recent: "1" });

    expect(rpc.mock.calls[0]![1]).toMatchObject({ filters: { country: "SN", continent: "AF", tree: 4, recent: true } });
  });

  it("en mode économie de données, sont groupés et moins nombreux", async () => {
    rpc.mockResolvedValue({ data: cells, error: null });

    await readMapView({ ...query, zoom: 14, saver: "1" });

    expect(rpc.mock.calls[0]![1]).toMatchObject({ filters: { aggregate: true }, max_results: mapLimits.saverMaxResults });
  });

  it("reviennent en points de près", async () => {
    const points = { mode: "points", total: 1, items: [[id, -16.74, 12.92]], latest: [] };
    rpc.mockResolvedValue({ data: points, error: null });

    await expect(readMapView({ ...query, zoom: 14 })).resolves.toEqual(points);
  });

  it("une emprise que la base refuse est une erreur de saisie", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "22023" } });

    await expect(readMapView(query)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("une autre erreur de la base est une erreur interne", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "57014" } });

    await expect(readMapView(query)).rejects.toMatchObject({ code: "INTERNAL" });
  });

  it.each([
    ["sans mode", { total: 0, items: [], latest: [] }],
    ["avec des points mal formés", { mode: "points", total: 1, items: [["pas-un-uuid", 1, 2]], latest: [] }],
    ["avec un compte négatif", { mode: "cells", total: -1, items: [], latest: [] }],
  ])("une réponse %s est refusée", async (_name, data) => {
    rpc.mockResolvedValue({ data, error: null });

    await expect(readMapView(query)).rejects.toMatchObject({ code: "INTERNAL" });
  });
});

describe("la fiche d'un arbre", () => {
  const tree = {
    tree_type_id: 4,
    other_tree_label: null,
    country_code: "SN",
    city: "Kafountine",
    planted_on: "2026-12-10",
    message: "Pour ma fille",
    planter_id: "2f1c9d0e-3b5a-4c7d-8e9f-0a1b2c3d4e5f",
    planter_first_name: "Awa",
    planter_last_name: "Diatta",
    photo_thumbnail_path: "arbre/a-480.webp",
    photo_width: 960,
    photo_height: 720,
  };

  it("est lue dans la vue publique, avec l'adresse de sa miniature", async () => {
    row.mockReturnValue({ data: tree, error: null });

    await expect(readMapTree(id)).resolves.toEqual({
      id,
      treeType: 4,
      other: null,
      country: "SN",
      city: "Kafountine",
      plantedOn: "2026-12-10",
      message: "Pour ma fille",
      planter: "Awa Diatta",
      planterId: "2f1c9d0e-3b5a-4c7d-8e9f-0a1b2c3d4e5f",
      photo: { src: "https://fichiers.test/plantation-public/arbre/a-480.webp", width: 480, height: 360 },
    });
    expect(row.mock.calls[0]).toEqual(["public_plantations", id]);
  });

  it("d'un compte suspendu ou supprimé, ne donne ni nom ni lien", async () => {
    row.mockReturnValue({
      data: { ...tree, planter_id: null, planter_first_name: null, planter_last_name: null },
      error: null,
    });

    await expect(readMapTree(id)).resolves.toMatchObject({ planter: null, planterId: null });
  });

  it("sans nom à afficher, ne donne pas de lien", async () => {
    row.mockReturnValue({ data: { ...tree, planter_first_name: null, planter_last_name: null }, error: null });

    await expect(readMapTree(id)).resolves.toMatchObject({ planter: null, planterId: null });
  });

  it.each([
    ["sans photo", { photo_thumbnail_path: null }],
    ["sans largeur", { photo_width: null }],
    ["sans hauteur", { photo_height: null }],
  ])("%s, n'annonce aucune image", async (_name, missing) => {
    row.mockReturnValue({ data: { ...tree, ...missing }, error: null });

    await expect(readMapTree(id)).resolves.toMatchObject({ photo: null });
  });

  it("une photo plus étroite que la miniature garde sa largeur", async () => {
    row.mockReturnValue({ data: { ...tree, photo_width: 300, photo_height: 400 }, error: null });

    await expect(readMapTree(id)).resolves.toMatchObject({ photo: { width: 300, height: 400 } });
  });

  it.each([
    ["sans nom ni prénom", null, null, null],
    ["avec le prénom seul", "Awa", null, "Awa"],
    ["avec le nom seul", null, "Diatta", "Diatta"],
  ])("%s", async (_name, first, last, planter) => {
    row.mockReturnValue({ data: { ...tree, planter_first_name: first, planter_last_name: last }, error: null });

    await expect(readMapTree(id)).resolves.toMatchObject({ planter });
  });

  it("un arbre que la vue ne montre pas est introuvable", async () => {
    row.mockReturnValue({ data: null, error: null });

    await expect(readMapTree(id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("une erreur de la base est une erreur interne", async () => {
    row.mockReturnValue({ data: null, error: { code: "08006" } });

    await expect(readMapTree(id)).rejects.toMatchObject({ code: "INTERNAL" });
  });
});

describe("les villes", () => {
  it("sont cherchées par leur début", async () => {
    rpc.mockResolvedValue({ data: [["Kafountine", "SN", -16.75, 12.93]], error: null });

    await expect(searchCities("kafou")).resolves.toEqual([["Kafountine", "SN", -16.75, 12.93]]);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("map_cities", { query: "kafou" });
  });

  it("une erreur de la base est une erreur interne", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "08006" } });

    await expect(searchCities("kafou")).rejects.toMatchObject({ code: "INTERNAL" });
  });
});

describe("la recherche d'un lieu", () => {
  const answer = [{ display_name: "Kafountine, Bignona, Sénégal", boundingbox: ["12.85", "12.99", "-16.80", "-16.68"], lat: "12.92" }];

  function serve(body: unknown, init?: ResponseInit) {
    const fetcher = vi.fn<(url: URL, options: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify(body), init));
    vi.stubGlobal("fetch", fetcher);
    return fetcher;
  }

  beforeEach(() => {
    consume.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  });

  it("rend des emprises dans l'ordre de la carte : ouest, sud, est, nord", async () => {
    serve(answer);

    await expect(searchPlaces("kafountine", "fr")).resolves.toEqual([
      { name: "Kafountine, Bignona, Sénégal", box: [-16.8, 12.85, -16.68, 12.99] },
    ]);
  });

  it("interroge le service en se nommant, dans la langue de la page, avec un nombre borné de réponses", async () => {
    const fetcher = serve(answer);

    await searchPlaces("Kafountine & environs", "en");

    const [url, options] = fetcher.mock.calls[0]!;
    expect(url.origin).toBe("https://nominatim.openstreetmap.org");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: "Kafountine & environs",
      format: "jsonv2",
      limit: "5",
      "accept-language": "en",
    });
    expect(options.headers).toEqual({ "User-Agent": expect.stringContaining("(+https://site.test)") });
  });

  it("ne garde que le nombre de lieux prévu", async () => {
    serve(Array.from({ length: 9 }, () => answer[0]));

    await expect(searchPlaces("kafountine", "fr")).resolves.toHaveLength(5);
  });

  it("passe par la limite commune à tout le site, avant d'interroger", async () => {
    const fetcher = serve(answer);
    consume.mockResolvedValue({ allowed: false, retryAfterSeconds: 0 });

    await expect(searchPlaces("kafountine", "fr")).rejects.toMatchObject({ code: "RATE_LIMITED", retryAfterSeconds: 1 });
    expect(consume).toHaveBeenCalledExactlyOnceWith("map.places|service", { max: 1, windowSeconds: 1 });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("un refus du service devient « service indisponible »", async () => {
    serve({}, { status: 403 });

    await expect(searchPlaces("kafountine", "fr")).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("une panne de réseau devient « service indisponible »", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("fetch failed");
    });

    await expect(searchPlaces("kafountine", "fr")).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it.each([
    ["qui n'est pas une liste", { error: "nope" }],
    ["sans emprise", [{ display_name: "Kafountine" }]],
    ["avec une emprise hors du globe", [{ display_name: "Ailleurs", boundingbox: ["0", "1", "500", "501"] }]],
  ])("une réponse %s devient « service indisponible »", async (_name, body) => {
    serve(body);

    await expect(searchPlaces("kafountine", "fr")).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});
