// @vitest-environment node
// Les services de la galerie et du profil public, sans base ni réseau : ce qu'ils demandent, ce qu'ils
// rendent, et comment ils refusent.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { galleryLimits } from "@/constants/gallery";
import { cacheTags } from "@/constants/cache-tags";
import { encodeCursor } from "@/lib/gallery/cursor";

const cached = vi.hoisted(() => [] as { key: string[]; options: { tags?: string[]; revalidate?: number } }[]);
const rpc = vi.hoisted(() => vi.fn());
const view = vi.hoisted(() => vi.fn());
const selected = vi.hoisted(() => ({ table: "", columns: "", id: "", limit: 0 }));
// Les compteurs du réseau social ont leur propre lecture, testée à part.
const socialCounts = vi.hoisted(() =>
  vi.fn<(ids: readonly string[]) => Promise<Map<string, unknown>>>(async () => new Map()),
);

vi.mock("@/services/social/counts", () => ({ readSocialCounts: socialCounts }));

vi.mock("next/cache", () => ({
  unstable_cache: <T,>(read: T, key: string[], options: { tags?: string[]; revalidate?: number }) => {
    cached.push({ key, options });
    return read;
  },
}));
vi.mock("@/lib/supabase/public", () => ({
  createPublicSupabase: () => ({
    rpc: (name: string, args: unknown) => ({ abortSignal: async () => rpc(name, args) }),
    from: (table: string) => {
      selected.table = table;
      const query = {
        select: (columns: string) => {
          selected.columns = columns;
          return query;
        },
        eq: (_column: string, id: string) => {
          selected.id = id;
          return query;
        },
        limit: (count: number) => {
          selected.limit = count;
          return query;
        },
        abortSignal: () => query,
        maybeSingle: async () => view(),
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

const { getGalleryPage, orNullWhileBuilding, readGalleryPage } = await import("@/services/gallery/read");
const { getPublicProfile } = await import("@/services/profile/public");

const first = "0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a11";
const last = "0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a12";
const planter = "0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a21";

const row = (id: string, plantedOn: string) => ({
  id,
  tree_type_id: 4,
  other_tree_label: null,
  country_code: "SN",
  city: "Kafountine",
  planted_on: plantedOn,
  message: "Pour ma fille",
  planter_id: planter,
  planter_first_name: "Awa",
  planter_last_name: "Diatta",
  planter_avatar_path: null,
  photo_thumbnail_path: `${id}-480.webp`,
  photo_medium_path: `${id}-960.webp`,
  photo_dominant_color: "#2e9e65",
  photo_width: 960,
  photo_height: 720,
  tree_names: { fr: "Baobab", en: "Baobab tree" },
  country_names: { fr: "Sénégal", en: "Senegal" },
});

const page = { items: [row(first, "2026-12-10"), row(last, "2026-12-09")], more: true };

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});

afterEach(() => {
  rpc.mockReset();
  view.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("une page de la galerie", () => {
  it("est demandée à la fonction de la base, avec les filtres et la taille de page", async () => {
    rpc.mockResolvedValue({ data: page, error: null });

    await readGalleryPage("fr", { country: "SN", tree: 4, q: "bao", sort: "old" });

    expect(rpc).toHaveBeenCalledExactlyOnceWith("gallery_page", {
      filters: { country: "SN", tree: 4, q: "bao", sort: "old" },
      page_size: galleryLimits.pageSize,
    });
  });

  it("porte les compteurs réels des arbres qui en ont, demandés en une seule fois", async () => {
    rpc.mockResolvedValue({ data: page, error: null });
    const counts = { comments: 2, encouragement: 0, bravo: 3, seedling: 1, heart: 0 };
    socialCounts.mockResolvedValueOnce(new Map([[first, counts]]));

    const result = await readGalleryPage("fr", {});

    expect(socialCounts).toHaveBeenLastCalledWith([first, last]);
    expect(result.items[0]!.social).toEqual(counts);
    // Sans compteurs lus, la carte n'en affiche pas : jamais de zéro inventé.
    expect(result.items[1]!.social).toBeUndefined();
  });

  it("devient des cartes, dans la langue demandée, et donne le curseur de la suite", async () => {
    rpc.mockResolvedValue({ data: page, error: null });

    const result = await readGalleryPage("en", {});

    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({ id: first, tree: "Baobab tree", country: "Senegal", city: "Kafountine" });
    expect(result.items[0]!.photo.thumbnail.src).toBe(`https://fichiers.test/plantation-public/${first}-480.webp`);
    // Le curseur est celui de la dernière ligne : l'arbre suivant se lit juste après elle.
    expect(result.nextCursor).toBe(encodeCursor(["2026-12-09", last]));
  });

  it("n'a pas de curseur sur la dernière page", async () => {
    rpc.mockResolvedValue({ data: { ...page, more: false }, error: null });

    await expect(readGalleryPage("fr", {})).resolves.toMatchObject({ nextCursor: null });
  });

  it("n'a ni carte ni curseur quand rien ne correspond", async () => {
    rpc.mockResolvedValue({ data: { items: [], more: false }, error: null });

    await expect(readGalleryPage("fr", { country: "NZ" })).resolves.toEqual({ items: [], nextCursor: null });
  });

  it("reprend après le curseur reçu", async () => {
    rpc.mockResolvedValue({ data: page, error: null });

    await readGalleryPage("fr", {}, { cursor: encodeCursor(["2026-12-09", last]) });

    expect(rpc.mock.calls[0]![1]).toMatchObject({ after_date: "2026-12-09", after_id: last });
    expect(rpc.mock.calls[0]![1]).not.toHaveProperty("skip");
  });

  it("saute le nombre d'arbres demandé pour une page numérotée", async () => {
    rpc.mockResolvedValue({ data: page, error: null });

    await readGalleryPage("fr", {}, { skip: 24 });

    expect(rpc.mock.calls[0]![1]).toMatchObject({ skip: 24 });
    expect(rpc.mock.calls[0]![1]).not.toHaveProperty("after_date");
  });

  it("refuse un curseur qui n'a pas la bonne forme, sans interroger la base", async () => {
    await expect(readGalleryPage("fr", {}, { cursor: "pas-un-curseur" })).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("traduit un paramètre refusé par la base en erreur de validation", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "22023", message: "q trop courte" } });

    await expect(readGalleryPage("fr", {})).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("garde le détail d'une panne dans les journaux, pas dans l'erreur rendue", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "08006", message: "connexion à db.interne.test refusée" } });

    const error = await readGalleryPage("fr", {}).catch((caught: unknown) => caught);

    expect(error).toMatchObject({ code: "INTERNAL" });
    expect(String((error as Error).message)).not.toContain("db.interne.test");
  });

  it.each([
    ["rien", null],
    ["un tableau", []],
    ["des lignes sans photo", { items: [{ ...row(first, "2026-12-10"), photo_thumbnail_path: null }], more: false }],
    ["une couleur douteuse", { items: [{ ...row(first, "2026-12-10"), photo_dominant_color: "red" }], more: false }],
    ["un indicateur absent", { items: [] }],
  ])("refuse une réponse inattendue (%s), sans l'afficher", async (_label, data) => {
    rpc.mockResolvedValue({ data, error: null });

    await expect(readGalleryPage("fr", {})).rejects.toMatchObject({ code: "INTERNAL" });
  });
});

describe("les pages préparées à l'avance", () => {
  it("se relisent chaque minute, et dès que la carte est revalidée", () => {
    const entry = cached.find(({ key }) => key[0] === "gallery:page");

    expect(entry?.options).toMatchObject({ revalidate: 60, tags: [cacheTags.map] });
  });

  it("calculent le nombre d'arbres à sauter d'après le numéro de page", async () => {
    rpc.mockResolvedValue({ data: page, error: null });

    await getGalleryPage("fr", 1);
    await getGalleryPage("fr", 3, { planter });

    expect(rpc.mock.calls[0]![1]).toMatchObject({ skip: 0 });
    expect(rpc.mock.calls[1]![1]).toMatchObject({ skip: 2 * galleryLimits.pageSize, filters: { planter } });
  });

  it("sortent sans arbres quand la base est muette pendant le build", async () => {
    vi.stubEnv("NEXT_PHASE", "phase-production-build");
    rpc.mockResolvedValue({ data: null, error: { message: "connexion refusée" } });

    await expect(getGalleryPage("fr", 1)).resolves.toBeNull();
  });

  it("échouent en service : Next.js garde alors la dernière page réussie", async () => {
    vi.stubEnv("NEXT_PHASE", "phase-production-server");
    rpc.mockResolvedValue({ data: null, error: { message: "connexion refusée" } });

    await expect(getGalleryPage("fr", 1)).rejects.toMatchObject({ code: "INTERNAL" });
  });

  it("laissent passer ce que la lecture a rendu", async () => {
    await expect(orNullWhileBuilding(async () => 42)).resolves.toBe(42);
  });
});

describe("le profil public", () => {
  const profile = {
    id: planter,
    first_name: "Awa",
    last_name: "Diatta",
    country_code: "SN",
    city: "Kafountine",
    bio: "Je plante pour ma fille.",
    avatar_path: `${planter}/avatar.webp`,
    approved_trees_count: 3,
    created_at: "2026-11-02T09:30:00+00:00",
  };

  it("est lu dans la vue publique, par identifiant, avec les seules colonnes montrables", async () => {
    view.mockResolvedValue({ data: profile, error: null });

    await getPublicProfile(planter, "fr");

    expect(selected).toMatchObject({ table: "public_profiles", id: planter, limit: 1 });
    // Ni e-mail, ni rôle, ni langue, ni état du compte.
    expect(selected.columns.split(", ")).toEqual([
      "id",
      "first_name",
      "last_name",
      "country_code",
      "city",
      "bio",
      "avatar_path",
      "approved_trees_count",
      "created_at",
    ]);
  });

  it("rend le nom, le pays dans la langue de la page, l'avatar et la date d'inscription", async () => {
    view.mockResolvedValue({ data: profile, error: null });

    await expect(getPublicProfile(planter, "fr")).resolves.toEqual({
      id: planter,
      name: "Awa Diatta",
      avatar: `https://fichiers.test/avatars/${planter}/avatar.webp`,
      country: "Sénégal",
      city: "Kafountine",
      bio: "Je plante pour ma fille.",
      joinedOn: "2026-11-02",
      trees: 3,
    });
    await expect(getPublicProfile(planter, "en")).resolves.toMatchObject({ country: "Senegal" });
  });

  it("n'invente rien pour ce que la personne n'a pas rempli", async () => {
    view.mockResolvedValue({
      data: { ...profile, first_name: null, last_name: null, country_code: null, city: null, bio: null, avatar_path: null },
      error: null,
    });

    await expect(getPublicProfile(planter, "fr")).resolves.toMatchObject({
      name: "",
      avatar: null,
      country: null,
      city: null,
      bio: null,
    });
  });

  it("n'existe pas pour un compte absent de la vue (inconnu, suspendu, supprimé ou sans arbre approuvé)", async () => {
    view.mockResolvedValue({ data: null, error: null });

    await expect(getPublicProfile(planter, "fr")).resolves.toBeNull();
  });

  it("affiche tel quel un code de pays que Intl ne sait pas lire, plutôt que d'échouer", async () => {
    view.mockResolvedValue({ data: { ...profile, country_code: "1" }, error: null });

    await expect(getPublicProfile(planter, "fr")).resolves.toMatchObject({ country: "1" });
  });

  it("refuse une ligne inattendue, sans l'afficher", async () => {
    view.mockResolvedValue({ data: { ...profile, approved_trees_count: -1 }, error: null });

    await expect(getPublicProfile(planter, "fr")).rejects.toMatchObject({ code: "INTERNAL" });
  });

  it("sort comme introuvable quand la base est muette pendant le build, et échoue ensuite", async () => {
    view.mockResolvedValue({ data: null, error: { message: "connexion refusée" } });

    vi.stubEnv("NEXT_PHASE", "phase-production-build");
    await expect(getPublicProfile(planter, "fr")).resolves.toBeNull();

    vi.stubEnv("NEXT_PHASE", "phase-production-server");
    await expect(getPublicProfile(planter, "fr")).rejects.toMatchObject({ code: "INTERNAL" });
  });

  it("se relit chaque minute, et dès que la carte est revalidée", () => {
    const entry = cached.find(({ key }) => key[0] === "profile:public");

    expect(entry?.options).toMatchObject({ revalidate: 60, tags: [cacheTags.map] });
  });
});
