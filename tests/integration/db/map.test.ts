/**
 * Les deux fonctions de lecture de la carte, appelées comme le ferait un visiteur : clé anonyme.
 *
 * Les arbres de ce fichier sont plantés au milieu du Pacifique Sud, loin de ceux du seed et des
 * autres tests : ce qu'une emprise de cette zone renvoie ne dépend que de ce fichier.
 */
import { randomUUID } from "node:crypto";

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import {
  anonClient,
  cleanup,
  closePool,
  createUser,
  daysFromToday,
  insertPlantation,
  pool,
  sql,
  treeTypeId,
  type PlantationStatus,
} from "./helpers/db";

type Point = [id: string, longitude: number, latitude: number];
type Cell = [longitude: number, latitude: number, trees: number];
type Latest = [id: string, tree: number, other: string | null, country: string, city: string | null, plantedOn: string];
type View =
  | { mode: "points"; total: number; items: Point[]; latest: Latest[] }
  | { mode: "cells"; total: number; items: Cell[]; latest: Latest[] };

type Box = { west: number; south: number; east: number; north: number };

/** Une emprise de 8 degrés de côté, en plein océan. */
const ocean: Box = { west: -136, south: -44, east: -128, north: -36 };
const near: Box = { west: -134.2, south: -41.2, east: -133.8, north: -40.8 };

const visitor = anonClient();
let planter: string;

async function view(box: Box, zoom: number, filters: Record<string, unknown> = {}, maxResults = 300): Promise<View> {
  const { data, error } = await visitor.rpc("plantations_in_bbox", {
    min_lon: box.west,
    min_lat: box.south,
    max_lon: box.east,
    max_lat: box.north,
    zoom,
    filters: filters as never,
    max_results: maxResults,
  });
  if (error) throw new Error(`${error.code} ${error.message}`);
  return data as unknown as View;
}

async function refusal(box: Partial<Record<keyof Box, number | string | null>>, zoom: number | null) {
  const full = { ...near, ...box };
  const { error } = await visitor.rpc("plantations_in_bbox", {
    min_lon: full.west as number,
    min_lat: full.south as number,
    max_lon: full.east as number,
    max_lat: full.north as number,
    zoom: zoom as number,
  });
  return error?.code ?? null;
}

type Tree = { longitude?: number; latitude?: number; status?: PlantationStatus; country?: string; tree?: string; plantedOn?: string };

function plant(tree: Tree = {}) {
  return insertPlantation(planter, {
    status: tree.status ?? "approved",
    longitude: tree.longitude ?? -134,
    latitude: tree.latitude ?? -41,
    country: tree.country,
    tree: tree.tree,
    plantedOn: tree.plantedOn,
  });
}

/** Beaucoup d'arbres approuvés d'un coup, étalés à partir d'un point. */
async function plantMany(count: number) {
  await sql(
    `insert into public.plantations
       (client_id, user_id, tree_type_id, country_code, latitude, longitude, location_source, planted_on, status)
     select gen_random_uuid(), $1, $2, 'SN', -41.15 + (n % 20) * 0.01, -134.15 + (n / 20) * 0.01,
            'gps', current_date - 1, 'approved'
       from generate_series(0, $3 - 1) as n`,
    [planter, await treeTypeId("mango"), count],
  );
}

beforeAll(async () => {
  planter = (await createUser()).id;
});

afterEach(async () => {
  await sql("delete from public.plantations where user_id = $1", [planter]);
});

afterAll(async () => {
  await cleanup();
  await closePool();
});

describe("ce qui est montré", () => {
  it.each(["pending", "rejected", "flagged"] as const)("un arbre %s n'apparaît ni en point, ni en groupe, ni dans la liste", async (status) => {
    await plant({ status });

    expect(await view(near, 12)).toEqual({ mode: "points", total: 0, items: [], latest: [] });
    expect(await view(ocean, 6)).toEqual({ mode: "cells", total: 0, items: [], latest: [] });
  });

  it("un arbre approuvé apparaît, avec sa position arrondie", async () => {
    const id = await plant();

    expect((await view(near, 12)).items).toEqual([[id, -134, -41]]);
    expect((await view(ocean, 6)).items).toEqual([[-134, -41, 1]]);
  });

  it("un arbre dont le planteur a supprimé son compte reste sur la carte", async () => {
    const id = await plant();
    await sql("update public.plantations set user_id = null where id = $1", [id]);
    try {
      expect((await view(near, 12)).items).toEqual([[id, -134, -41]]);
    } finally {
      await sql("delete from public.plantations where id = $1", [id]);
    }
  });

  it("aucune donnée du planteur ni de la modération ne sort", async () => {
    const id = await plant();
    await sql("update public.plantations set moderation_note = 'note interne' where id = $1", [id]);

    const text = JSON.stringify([await view(near, 12), await view(ocean, 6)]);
    expect(text).not.toContain(planter);
    expect(text).not.toContain("note interne");
    expect(text).not.toContain("Awa");
  });
});

describe("position exacte", () => {
  const exact = { longitude: -134.123456, latitude: -40.987654 };

  it("seule la position publique sort, et elle diffère de la position enregistrée", async () => {
    const id = await plant(exact);
    const [stored] = await sql<{ lon: number; lat: number }>(
      `select extensions.st_x(location::extensions.geometry) as lon, extensions.st_y(location::extensions.geometry) as lat
         from public.plantations where id = $1`,
      [id],
    );
    expect(stored).toEqual({ lon: exact.longitude, lat: exact.latitude });

    const points = await view(near, 12);
    expect(points.items).toEqual([[id, -134.12, -40.99]]);
    const cells = await view(ocean, 6);
    expect(cells.items).toEqual([[-134.12, -40.99, 1]]);

    const text = JSON.stringify([points, cells]);
    expect(text).not.toContain("123456");
    expect(text).not.toContain("987654");
  });

  it("une emprise qui contient la position exacte mais pas la position publique ne renvoie rien", async () => {
    await plant(exact);

    const around = { west: -134.1245, east: -134.1225, south: -40.9885, north: -40.9865 };
    expect((await view(around, 18)).total).toBe(0);
  });

  it("une emprise qui contient la position publique mais pas la position exacte renvoie l'arbre", async () => {
    const id = await plant(exact);

    const around = { west: -134.1205, east: -134.1195, south: -40.9905, north: -40.9895 };
    expect((await view(around, 18)).items).toEqual([[id, -134.12, -40.99]]);
  });

  it("aucune des deux fonctions ne lit les colonnes de la position exacte", async () => {
    const rows = await sql<{ name: string; body: string }>(
      `select proname as name, prosrc as body from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and proname in ('plantations_in_bbox', 'map_cities')`,
    );
    expect(rows.map((row) => row.name).sort()).toEqual(["map_cities", "plantations_in_bbox"]);
    for (const { body } of rows) expect(body).not.toMatch(/p\.(?:location\b|latitude|longitude)/);
  });
});

describe("plafonds", () => {
  it("jamais plus de 300 points, et le total dit combien il y en a", async () => {
    await plantMany(320);

    const result = await view(near, 12);
    expect(result.total).toBe(320);
    expect(result.items).toHaveLength(300);
  });

  it.each([
    [50, 50],
    [10_000, 300],
    [0, 1],
    [-5, 1],
  ])("max_results = %i donne %i points", async (asked, expected) => {
    await plantMany(310);

    expect((await view(near, 12, {}, asked)).items).toHaveLength(expected);
  });

  it("jamais plus de groupes que demandé : la grille s'élargit, aucun arbre n'est perdu", async () => {
    await plant({ longitude: -135.5, latitude: -43.5 });
    await plant({ longitude: -131.5, latitude: -43.5 });
    await plant({ longitude: -135.5, latitude: -37.5 });
    await plant({ longitude: -131.5, latitude: -37.5 });
    await plant({ longitude: -129.5, latitude: -40.5 });
    expect((await view(ocean, 9)).items).toHaveLength(5);

    const capped = await view(ocean, 9, {}, 2);
    expect(capped.items.length).toBeLessThanOrEqual(2);
    expect((capped.items as Cell[]).reduce((sum, [, , trees]) => sum + trees, 0)).toBe(5);
    expect(capped.total).toBe(5);
  });
});

describe("groupes", () => {
  it.each([3, 6, 8, 10])("au zoom %i, la somme des groupes est le nombre d'arbres de l'emprise", async (zoom) => {
    await plantMany(120);
    await plant({ longitude: -129.2, latitude: -36.5 });
    await plant({ longitude: -135.9, latitude: -43.9 });
    // Hors de l'emprise : ne doit pas compter.
    await plant({ longitude: -127.5, latitude: -40 });
    await plant({ status: "pending" });

    const [{ n }] = (await sql<{ n: number }>(
      `select count(*)::int as n from public.plantations
        where status = 'approved'
          and extensions.st_x(public_location::extensions.geometry) between $1 and $3
          and extensions.st_y(public_location::extensions.geometry) between $2 and $4`,
      [ocean.west, ocean.south, ocean.east, ocean.north],
    )) as [{ n: number }];
    expect(n).toBe(122);

    const result = await view(ocean, zoom);
    expect(result.mode).toBe("cells");
    expect((result.items as Cell[]).reduce((sum, [, , trees]) => sum + trees, 0)).toBe(122);
    expect(result.total).toBe(122);
  });

  it("la taille des groupes dépend du zoom", async () => {
    await plant({ longitude: -134.5, latitude: -41 });
    await plant({ longitude: -133.5, latitude: -41 });

    expect((await view(ocean, 5)).items).toEqual([[-134, -41, 2]]);
    expect((await view(ocean, 10)).items).toEqual([
      [-134.5, -41, 1],
      [-133.5, -41, 1],
    ]);
  });

  it("le centre d'un groupe est au milieu de ses arbres", async () => {
    await plant({ longitude: -134.4, latitude: -41.2 });
    await plant({ longitude: -134.2, latitude: -41 });

    expect((await view(ocean, 5)).items).toEqual([[-134.3, -41.1, 2]]);
  });

  it("le seuil est au zoom 12 : des groupes avant, des points à partir de là", async () => {
    await plant();

    expect((await view(near, 11)).mode).toBe("cells");
    expect((await view(near, 12)).mode).toBe("points");
  });

  it("avec « aggregate », aucun point même de près", async () => {
    await plant();

    expect(await view(near, 14, { aggregate: true })).toMatchObject({ mode: "cells", items: [[-134, -41, 1]] });
  });
});

describe("bords", () => {
  it("deux emprises voisines ne comptent pas deux fois l'arbre posé sur leur frontière", async () => {
    await plant({ longitude: -135, latitude: -41 });

    const west = await view({ west: -140, south: -44, east: -135, north: -36 }, 6);
    const east = await view({ west: -135, south: -44, east: -130, north: -36 }, 6);
    expect([west.total, east.total]).toEqual([0, 1]);
  });

  it("de même pour deux emprises l'une au-dessus de l'autre", async () => {
    await plant({ longitude: -134, latitude: -40 });

    const south = await view({ west: -136, south: -44, east: -128, north: -40 }, 6);
    const north = await view({ west: -136, south: -40, east: -128, north: -36 }, 6);
    expect([south.total, north.total]).toEqual([0, 1]);
  });

  it("au bout du monde, le bord est compte", async () => {
    await plant({ longitude: 180, latitude: -41 });

    expect((await view({ west: 176, south: -44, east: 180, north: -36 }, 6)).total).toBeGreaterThanOrEqual(1);
  });
});

describe("filtres", () => {
  it("par pays", async () => {
    await plant({ country: "SN" });
    const french = await plant({ country: "FR" });

    expect((await view(near, 12, { country: "FR" })).items).toEqual([[french, -134, -41]]);
    expect((await view(ocean, 6, { country: "FR" })).total).toBe(1);
  });

  it("par continent", async () => {
    await plant({ country: "SN" });
    const european = await plant({ country: "FR" });

    expect((await view(near, 12, { continent: "EU" })).items).toEqual([[european, -134, -41]]);
  });

  it("par type d'arbre", async () => {
    await plant({ tree: "mango" });
    const baobab = await plant({ tree: "baobab" });

    expect((await view(near, 12, { tree: await treeTypeId("baobab") })).items).toEqual([[baobab, -134, -41]]);
  });

  it("plantations récentes : les trente derniers jours", async () => {
    await plant({ plantedOn: daysFromToday(-60) });
    const recent = await plant({ plantedOn: daysFromToday(-10) });

    expect((await view(near, 12, { recent: true })).items).toEqual([[recent, -134, -41]]);
    expect((await view(near, 12, { recent: false })).total).toBe(2);
  });

  it("les filtres se cumulent", async () => {
    await plant({ country: "FR", tree: "mango" });
    await plant({ country: "SN", tree: "baobab" });

    expect((await view(near, 12, { country: "FR", tree: await treeTypeId("baobab") })).total).toBe(0);
  });

  it("la liste suit les mêmes filtres", async () => {
    await plant({ country: "SN" });
    const french = await plant({ country: "FR" });

    expect((await view(ocean, 6, { country: "FR" })).latest.map(([id]) => id)).toEqual([french]);
  });
});

describe("dernières plantations", () => {
  it("les dix plus récentes de l'emprise, avec de quoi les décrire, à tous les zooms", async () => {
    const ids: string[] = [];
    for (let age = 12; age >= 1; age--) ids.unshift(await plant({ plantedOn: daysFromToday(-age) }));
    await sql("update public.plantations set city = 'Kafountine' where id = $1", [ids[0]]);

    const result = await view(ocean, 6);
    expect(result.latest.map(([id]) => id)).toEqual(ids.slice(0, 10));
    expect(result.latest[0]).toEqual([ids[0], await treeTypeId("mango"), null, "SN", "Kafountine", daysFromToday(-1)]);
    expect((await view(near, 12)).latest).toEqual(result.latest);
  });

  it("le nom écrit pour un arbre « Autre » est donné", async () => {
    const other = await treeTypeId("other");
    await sql(
      `insert into public.plantations
         (client_id, user_id, tree_type_id, other_tree_label, country_code, latitude, longitude, location_source, planted_on, status)
       values ($1, $2, $3, 'Filao', 'SN', -41, -134, 'gps', current_date - 1, 'approved')`,
      [randomUUID(), planter, other],
    );

    expect((await view(near, 12)).latest[0]?.slice(1, 3)).toEqual([other, "Filao"]);
  });
});

describe("emprises refusées", () => {
  it.each([
    ["ouest après est", { west: -133, east: -134 }, 12],
    ["sud après nord", { south: -40, north: -41 }, 12],
    ["emprise vide", { west: -134, east: -134 }, 12],
    ["longitude hors bornes", { west: -181 }, 3],
    ["latitude hors bornes", { north: 91 }, 3],
    ["NaN", { west: "NaN" }, 12],
    ["infini", { east: "Infinity" }, 12],
    ["coordonnée absente", { west: null }, 12],
    ["zoom négatif", {}, -1],
    ["zoom trop grand", {}, 20],
    ["zoom absent", {}, null],
    ["le monde entier au zoom 12", { west: -180, south: -90, east: 180, north: 90 }, 12],
    ["trop haute pour ce zoom", { south: -80, north: 10 }, 12],
  ] as const)("%s", async (_name, box, zoom) => {
    expect(await refusal(box, zoom)).toBe("22023");
  });

  it("le monde entier est accepté de loin", async () => {
    expect(await refusal({ west: -180, south: -90, east: 180, north: 90 }, 2)).toBeNull();
  });
});

describe("index", () => {
  it("la recherche par emprise s'appuie sur l'index GiST des arbres approuvés", async () => {
    const client = await pool.connect();
    try {
      await client.query("begin");
      // Sur une table presque vide, l'index de la carte et un autre qui sait lire « approuvé »
      // (celui des statuts, ceux de la galerie) coûtent presque pareil, et l'état laissé par les
      // tests de charge (index gonflés, statistiques périmées) fait pencher la balance d'un côté
      // ou de l'autre. On retire donc les concurrents, le temps de la transaction : la question
      // posée est celle-ci, et elle n'a plus de coup de dés : la requête sait-elle se servir de
      // l'index de la carte ? (Les index qui portent une contrainte restent : ils ne lisent
      // ni le statut ni la position.)
      await client.query(
        `do $$
         declare competitor record;
         begin
           for competitor in
             select i.indexrelid::regclass as name
               from pg_index i
              where i.indrelid = 'public.plantations'::regclass
                and i.indexrelid <> 'public.plantations_approved_position_idx'::regclass
                and not exists (select 1 from pg_constraint c where c.conindid = i.indexrelid)
           loop
             execute format('drop index %s', competitor.name);
           end loop;
         end $$`,
      );
      // Sur une table presque vide, PostgreSQL lirait tout : on lui retire les autres chemins.
      await client.query("set local enable_seqscan = off");
      const { rows } = await client.query<{ "QUERY PLAN": string }>(
        `explain select count(*) from public.plantations p
          where p.status = 'approved'
            and p.public_location::extensions.geometry operator(extensions.&&)
                extensions.st_makeenvelope(-135, -42, -134, -41, 4326)`,
      );
      expect(rows.map((row) => row["QUERY PLAN"]).join("\n")).toContain("plantations_approved_position_idx");
    } finally {
      await client.query("rollback");
      client.release();
    }
  });
});

describe("recherche d'une ville", () => {
  async function plantIn(city: string, count: number, country = "SN", status: PlantationStatus = "approved") {
    for (let index = 0; index < count; index++) {
      const id = await plant({ country, status });
      await sql("update public.plantations set city = $2 where id = $1", [id, city]);
    }
  }

  async function search(query: string) {
    const { data, error } = await visitor.rpc("map_cities", { query });
    if (error) throw new Error(`${error.code} ${error.message}`);
    return data as unknown as [string, string, number, number][];
  }

  it("par le début du nom, sans tenir compte des majuscules, les plus plantées d'abord", async () => {
    await plantIn("Zzville-sur-Mer", 1);
    await plantIn("Zzville", 2, "FR");
    await plantIn("Autre part", 1);

    expect(await search("zzVIL")).toEqual([
      ["Zzville", "FR", -134, -41],
      ["Zzville-sur-Mer", "SN", -134, -41],
    ]);
  });

  it("une même ville écrite de deux façons ne compte qu'une fois", async () => {
    await plantIn("Zzdiannah", 1);
    await plantIn("ZZDIANNAH", 1);

    expect(await search("zzdia")).toHaveLength(1);
  });

  it("seulement les villes d'arbres approuvés", async () => {
    await plantIn("Zzcachee", 1, "SN", "pending");

    expect(await search("zzcach")).toEqual([]);
  });

  it("huit au plus", async () => {
    for (let index = 0; index < 10; index++) await plantIn(`Zzbourg ${index}`, 1);

    expect(await search("zzbourg")).toHaveLength(8);
  });

  it.each(["", "z", "  ", "%", "zz%", "z_"])("« %s » ne renvoie rien", async (query) => {
    await plantIn("Zzville", 1);

    expect(await search(query)).toEqual([]);
  });
});
