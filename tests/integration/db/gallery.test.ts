/**
 * La fonction de lecture de la galerie, appelée comme le ferait un visiteur : clé anonyme.
 *
 * Presque tous les tests filtrent sur le compte de test (`planter`) : les arbres d'autres fichiers
 * de test, ou du seed, ne changent donc pas ce qu'ils lisent.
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
  sql,
  treeTypeId,
  type PlantationStatus,
} from "./helpers/db";

type Item = {
  id: string;
  tree_type_id: number;
  other_tree_label: string | null;
  country_code: string;
  city: string | null;
  planted_on: string;
  message: string | null;
  planter_id: string | null;
  planter_first_name: string | null;
  planter_last_name: string | null;
  planter_avatar_path: string | null;
  photo_thumbnail_path: string;
  photo_medium_path: string;
  photo_dominant_color: string | null;
  photo_width: number;
  photo_height: number;
  tree_names: Record<string, string>;
  country_names: Record<string, string>;
};
type Page = { items: Item[]; more: boolean };
type Cursor = { date: string; id: string };

const visitor = anonClient();
let planter: string;

async function page(
  filters: Record<string, unknown> = {},
  options: { size?: number; after?: Cursor | null; skip?: number } = {},
): Promise<Page> {
  const { data, error } = await visitor.rpc("gallery_page", {
    filters: { planter, ...filters } as never,
    page_size: options.size ?? 12,
    after_date: options.after?.date ?? null,
    after_id: options.after?.id ?? null,
    skip: options.skip ?? 0,
  } as never);
  if (error) throw new Error(`${error.code} ${error.message}`);
  return data as unknown as Page;
}

async function refusal(args: Record<string, unknown>): Promise<string | null> {
  const { error } = await visitor.rpc("gallery_page", args as never);
  return error?.code ?? null;
}

type Tree = {
  status?: PlantationStatus;
  photo?: boolean;
  country?: string;
  tree?: string;
  city?: string | null;
  other?: string | null;
  plantedOn?: string;
  message?: string | null;
  owner?: string;
};

function plant(tree: Tree = {}) {
  return insertPlantation(tree.owner ?? planter, {
    status: tree.status ?? "approved",
    photo: tree.photo ?? true,
    country: tree.country,
    tree: tree.tree,
    city: tree.city,
    other: tree.other,
    plantedOn: tree.plantedOn,
    message: tree.message,
  });
}

const ids = (result: Page) => result.items.map((item) => item.id);

/** Lit toute la galerie, page après page, à partir du curseur de la dernière ligne servie. */
async function readAll(filters: Record<string, unknown> = {}, size = 12, between?: () => Promise<void>) {
  const seen: string[] = [];
  let after: Cursor | null = null;
  for (let guard = 0; guard < 50; guard++) {
    const current = await page(filters, { size, after });
    seen.push(...ids(current));
    if (!current.more) return seen;
    const last = current.items.at(-1)!;
    after = { date: last.planted_on, id: last.id };
    await between?.();
  }
  throw new Error("la lecture ne se termine pas");
}

beforeAll(async () => {
  planter = (await createUser({ first_name: "Awa", last_name: "Diatta" })).id;
});

afterEach(async () => {
  await sql("update public.profiles set status = 'active' where id = $1", [planter]);
  await sql("delete from public.plantations where user_id = $1", [planter]);
});

afterAll(async () => {
  await cleanup();
  await closePool();
});

describe("ce qui est montré", () => {
  it.each(["pending", "rejected", "flagged"] as const)("un arbre %s n'apparaît pas", async (status) => {
    await plant({ status });

    expect(await page()).toEqual({ items: [], more: false });
  });

  it("un arbre approuvé sans photo n'apparaît pas", async () => {
    await plant({ photo: false });

    expect((await page()).items).toEqual([]);
  });

  it("un arbre approuvé avec sa photo apparaît, avec son planteur et ses noms", async () => {
    const id = await plant({ city: "Kafountine", message: "Pour ma fille" });

    const { items } = await page();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id,
      country_code: "SN",
      city: "Kafountine",
      message: "Pour ma fille",
      planter_id: planter,
      planter_first_name: "Awa",
      planter_last_name: "Diatta",
      tree_names: { fr: "Manguier", en: "Mango tree" },
      country_names: { fr: "Sénégal" },
      photo_width: 960,
      photo_height: 720,
      photo_dominant_color: "#2e9e65",
    });
  });

  it("un arbre refusé ou retiré disparaît tout de suite", async () => {
    const id = await plant();
    expect(ids(await page())).toEqual([id]);

    await sql("update public.plantations set status = 'rejected' where id = $1", [id]);
    expect(await page()).toEqual({ items: [], more: false });

    await sql("update public.plantations set status = 'approved' where id = $1", [id]);
    expect(ids(await page())).toEqual([id]);

    await sql("delete from public.plantations where id = $1", [id]);
    expect(await page()).toEqual({ items: [], more: false });
  });

  it("un arbre dont la photo principale est retirée disparaît", async () => {
    const id = await plant();
    await sql("update public.plantations set primary_photo_id = null where id = $1", [id]);

    expect(await page()).toEqual({ items: [], more: false });
  });

  it("un arbre dont le planteur a supprimé son compte reste, sans planteur", async () => {
    const city = `Orpheline${randomUUID().slice(0, 8)}`;
    const id = await plant({ city });
    await sql("update public.plantations set user_id = null where id = $1", [id]);
    try {
      // Sans filtre de planteur : la galerie entière, retrouvée par le nom de sa ville.
      const { items } = await page({ planter: undefined, q: city });
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ id, planter_id: null, planter_first_name: null, planter_last_name: null });
    } finally {
      await sql("delete from public.plantations where id = $1", [id]);
    }
  });

  it("les arbres d'un compte suspendu quittent la galerie, puis reviennent à sa réactivation", async () => {
    const id = await plant();
    await sql("update public.profiles set status = 'suspended' where id = $1", [planter]);

    expect(await page()).toEqual({ items: [], more: false });

    await sql("update public.profiles set status = 'active' where id = $1", [planter]);
    expect(ids(await page())).toEqual([id]);
  });

  it("aucune donnée privée ne sort", async () => {
    const id = await plant({ message: "Un arbre" });
    await sql(
      `update public.plantations
          set moderation_note = 'note interne', latitude = 12.987654, longitude = -16.123456
        where id = $1`,
      [id],
    );
    const email = (await sql<{ email: string }>("select email from auth.users where id = $1", [planter]))[0]!.email;

    const text = JSON.stringify(await page());
    expect(text).not.toContain("note interne");
    expect(text).not.toContain(email);
    expect(text).not.toContain("12.987654");
    expect(text).not.toContain("-16.123456");
    expect(text).not.toMatch(/latitude|longitude|location|status|email|role/i);
  });

  it("chaque arbre est rendu comme la vue publique le rend", async () => {
    await plant({ city: "Thiès", message: "Bonjour", tree: "baobab", country: "SN" });
    await plant({ other: "Karité", country: "BF", plantedOn: daysFromToday(-5) });
    const rows = await sql<Record<string, unknown>>(
      `select id, tree_type_id, other_tree_label, country_code, city, planted_on::text as planted_on, message,
              planter_id, planter_first_name, planter_last_name, planter_avatar_path,
              photo_thumbnail_path, photo_medium_path, photo_dominant_color, photo_width, photo_height
         from public.public_plantations where planter_id = $1 order by id`,
      [planter],
    );

    const { items } = await page();
    const names = ["tree_names", "country_names"];
    const picked = items
      .map((item) => Object.fromEntries(Object.entries(item).filter(([key]) => !names.includes(key))))
      .sort((a, b) => String(a.id).localeCompare(String(b.id)));
    expect(rows).toHaveLength(2);
    expect(picked).toEqual(rows);
  });

  it("le planteur est libellé pour un arbre « Autre »", async () => {
    await plant({ other: "Karité" });

    const [item] = (await page()).items;
    expect(item).toMatchObject({ other_tree_label: "Karité", tree_names: { fr: "Autre" } });
  });
});

describe("ordre et pagination par curseur", () => {
  it("du plus récent au plus ancien, ou l'inverse", async () => {
    const old = await plant({ plantedOn: daysFromToday(-30) });
    const middle = await plant({ plantedOn: daysFromToday(-10) });
    const recent = await plant({ plantedOn: daysFromToday(-2) });

    expect(ids(await page())).toEqual([recent, middle, old]);
    expect(ids(await page({ sort: "new" }))).toEqual([recent, middle, old]);
    expect(ids(await page({ sort: "old" }))).toEqual([old, middle, recent]);
  });

  it("le nombre d'éléments est borné, et `more` dit s'il y a une suite", async () => {
    for (let n = 0; n < 5; n++) await plant({ plantedOn: daysFromToday(-n - 1) });

    expect(await page({}, { size: 5 })).toMatchObject({ more: false });
    const four = await page({}, { size: 4 });
    expect(four.items).toHaveLength(4);
    expect(four.more).toBe(true);
    // 24 au plus, quoi qu'on demande.
    for (let n = 5; n < 30; n++) await plant({ plantedOn: daysFromToday(-n - 1) });
    expect((await page({}, { size: 1000 })).items).toHaveLength(24);
  });

  it.each(["new", "old"] as const)("100 arbres, tri %s : ni doublon ni oubli, par pages de 12", async (sort) => {
    // Des dates identiques en grand nombre : seul l'identifiant les départage.
    await sql(
      `with inserted as (
         insert into public.plantations
           (client_id, user_id, tree_type_id, country_code, latitude, longitude, location_source, planted_on, status)
         select gen_random_uuid(), $1, $2, 'SN', 12.9, -16.7, 'gps', current_date - (n % 7), 'approved'
           from generate_series(1, 100) as n
         returning id)
       insert into public.plantation_photos
         (plantation_id, storage_path, thumbnail_path, medium_path, width, height, size_bytes)
       select id, $3 || '/' || id || '-960.webp', $3 || '/' || id || '-480.webp', $3 || '/' || id || '-960.webp',
              960, 720, 40000
         from inserted`,
      [planter, await treeTypeId("mango"), planter],
    );
    await sql(
      `update public.plantations pl set primary_photo_id = ph.id
         from public.plantation_photos ph
        where ph.plantation_id = pl.id and pl.user_id = $1`,
      [planter],
    );
    const expected = (
      await sql<{ id: string }>(
        `select id from public.plantations where user_id = $1 and status = 'approved'
          order by planted_on ${sort === "new" ? "desc" : "asc"}, id ${sort === "new" ? "desc" : "asc"}`,
        [planter],
      )
    ).map((row) => row.id);

    const seen = await readAll({ sort }, 12);

    expect(seen).toHaveLength(100);
    expect(new Set(seen).size).toBe(100);
    expect(seen).toEqual(expected);
  });

  it("des arbres qui arrivent ou qui partent entre deux pages ne font ni doublon ni oubli", async () => {
    const first: string[] = [];
    for (let n = 0; n < 30; n++) first.push(await plant({ plantedOn: daysFromToday(-n - 10) }));

    let step = 0;
    const seen = await readAll({}, 12, async () => {
      step += 1;
      // Un arbre tout neuf arrive en tête, un arbre déjà lu est retiré.
      await plant({ plantedOn: daysFromToday(-1) });
      if (step === 1) await sql("update public.plantations set status = 'rejected' where id = $1", [first[0]]);
    });

    expect(new Set(seen).size).toBe(seen.length);
    // Tout ce qui était là au départ et n'a pas été retiré avant d'être lu est vu une fois.
    expect(seen).toEqual(expect.arrayContaining(first.slice(12)));
  });

  it("les pages numérotées (`skip`) donnent les mêmes éléments que le curseur", async () => {
    for (let n = 0; n < 30; n++) await plant({ plantedOn: daysFromToday(-n - 1) });

    const byCursor = await readAll({}, 12);
    const byOffset = [
      ...ids(await page({}, { skip: 0 })),
      ...ids(await page({}, { skip: 12 })),
      ...ids(await page({}, { skip: 24 })),
    ];

    expect(byOffset).toEqual(byCursor);
    expect(ids(await page({}, { skip: 36 }))).toEqual([]);
  });

  it("le curseur et `skip` ne se combinent pas, et le curseur vient toujours en entier", async () => {
    await plant();
    const id = randomUUID();

    expect(await refusal({ filters: {}, page_size: 12, after_date: daysFromToday(0), after_id: id, skip: 12 })).toBe(
      "22023",
    );
    expect(await refusal({ filters: {}, page_size: 12, after_date: daysFromToday(0), after_id: null })).toBe("22023");
    expect(await refusal({ filters: {}, page_size: 12, after_date: null, after_id: id })).toBe("22023");
    expect(await refusal({ filters: {}, page_size: 12, skip: -1 })).toBe("22023");
    expect(await refusal({ filters: {}, page_size: 12, skip: 2401 })).toBe("22023");
  });
});

describe("filtres", () => {
  it("par pays, continent et espèce", async () => {
    const senegal = await plant({ country: "SN" });
    const brazil = await plant({ country: "BR", tree: "baobab" });
    const france = await plant({ country: "FR", tree: "oak" });

    expect(ids(await page({ country: "BR" }))).toEqual([brazil]);
    expect(ids(await page({ continent: "AF" }))).toEqual([senegal]);
    expect(ids(await page({ continent: "EU" }))).toEqual([france]);
    expect(ids(await page({ tree: await treeTypeId("oak") }))).toEqual([france]);
    expect(ids(await page({ country: "SN", tree: await treeTypeId("oak") }))).toEqual([]);
  });

  it("par planteur : un autre planteur n'y est pas", async () => {
    const other = (await createUser({ first_name: "Moussa", last_name: "Ba" })).id;
    await plant();
    const theirs = await plant({ owner: other });

    expect(ids(await page({ planter: other }))).toEqual([theirs]);
  });

  describe("recherche", () => {
    it("une ville, du début de son nom, sans tenir compte des accents ni des majuscules", async () => {
      const thies = await plant({ city: "Thiès" });
      await plant({ city: "Kafountine" });

      expect(ids(await page({ q: "thies" }))).toEqual([thies]);
      expect(ids(await page({ q: "THIÈ" }))).toEqual([thies]);
      expect(ids(await page({ q: "hiès" }))).toEqual([]);
    });

    it("une espèce, dans n'importe quelle langue, au début d'un mot", async () => {
      const mango = await plant({ tree: "mango" });
      const oil = await plant({ tree: "oil-palm" });

      expect(ids(await page({ q: "mangu" }))).toEqual([mango]);
      expect(ids(await page({ q: "mango" }))).toEqual([mango]);
      expect(ids(await page({ q: "palmier" }))).toEqual([oil]);
      expect(ids(await page({ q: "huile" }))).toEqual([oil]);
      expect(ids(await page({ q: "oil" }))).toEqual([oil]);
      expect(ids(await page({ q: "palm" }))).toEqual([oil]);
    });

    it("un pays, par son nom français ou anglais, sans accents", async () => {
      const senegal = await plant({ country: "SN" });
      await plant({ country: "BR" });

      expect(ids(await page({ q: "senegal" }))).toEqual([senegal]);
      expect(ids(await page({ q: "Sénég" }))).toEqual([senegal]);
    });

    it("le libellé d'un arbre « Autre »", async () => {
      const karite = await plant({ other: "Karité" });
      await plant({ other: "Ébène" });

      expect(ids(await page({ q: "karite" }))).toEqual([karite]);
    });

    it("la saisie est un texte, pas un motif", async () => {
      await plant({ city: "Dakar" });
      await plant({ city: "%Promo" });

      expect(await page({ q: "%" })).toMatchObject({ items: [{ city: "%Promo" }] });
      expect(ids(await page({ q: "_" }))).toEqual([]);
      expect(ids(await page({ q: "\\" }))).toEqual([]);
      expect(ids(await page({ q: "d%" }))).toEqual([]);
    });

    it("une recherche vide ne filtre rien, une recherche trop longue est refusée", async () => {
      await plant();

      expect(await page({ q: "   " })).toMatchObject({ items: [{}] });
      expect(await refusal({ filters: { q: "a".repeat(61) } })).toBe("22023");
    });

    it("la recherche se combine avec un filtre et un curseur", async () => {
      for (let n = 0; n < 15; n++) await plant({ city: `Zorkville ${n}`, plantedOn: daysFromToday(-n - 1) });
      await plant({ city: "Autre ville" });

      const seen = await readAll({ q: "zorkv" }, 12);
      expect(seen).toHaveLength(15);
      expect(await readAll({ q: "zorkv", country: "BR" }, 12)).toEqual([]);
    });
  });

  it.each([
    { country: "senegal" },
    { country: "S" },
    { continent: "afrique" },
    { tree: "mango" },
    { tree: "0" },
    { tree: "123456" },
    { planter: "pas-un-identifiant" },
    { sort: "random" },
  ])("une valeur invalide est refusée : %j", async (filters) => {
    expect(await refusal({ filters })).toBe("22023");
  });

  it("des filtres qui ne forment pas un objet sont refusés", async () => {
    expect(await refusal({ filters: [] })).toBe("22023");
    expect(await refusal({ filters: "q" })).toBe("22023");
    expect(await refusal({ filters: null })).toBe("22023");
  });
});

describe("accès", () => {
  it("un visiteur la lit, mais ne lit ni les plantations ni les photos", async () => {
    await plant();

    expect((await page()).items).toHaveLength(1);
    expect((await visitor.from("plantations").select("id").limit(1)).data ?? []).toEqual([]);
    expect((await visitor.from("plantation_photos").select("id").limit(1)).data ?? []).toEqual([]);
  });

  it("son index de recherche ne dépend que d'une fonction immuable", async () => {
    const rows = await sql<{ volatile: string }>(
      "select provolatile as volatile from pg_proc where oid = 'private.search_key(text)'::regprocedure",
    );
    expect(rows).toEqual([{ volatile: "i" }]);
    expect(await sql("select private.search_key('Ça Va, Œil ÀÉÎÕÜ') as key")).toEqual([{ key: "ca va, œil aeiou" }]);
  });
});

describe("profil public d'un planteur", () => {
  // Les colonnes que lit `getPublicProfile` : si la vue en retire une, ce test le dit avant la production.
  const columns = "id, first_name, last_name, country_code, city, bio, avatar_path, approved_trees_count, created_at";
  const profile = (id: string) => visitor.from("public_profiles").select(columns).eq("id", id).limit(1).maybeSingle();

  it("se lit avec les colonnes du service, et compte les arbres approuvés", async () => {
    await plant();
    await plant();
    await plant({ status: "pending" });

    const { data, error } = await profile(planter);

    expect(error).toBeNull();
    expect(data).toMatchObject({ id: planter, approved_trees_count: 2 });
  });

  it("n'existe plus pour un compte suspendu, et revient à sa réactivation", async () => {
    await plant();
    await sql("update public.profiles set status = 'suspended' where id = $1", [planter]);

    expect((await profile(planter)).data).toBeNull();

    await sql("update public.profiles set status = 'active' where id = $1", [planter]);
    expect((await profile(planter)).data).not.toBeNull();
  });

  it("n'existe plus pour un compte supprimé", async () => {
    const other = await createUser();
    await insertPlantation(other.id, { status: "approved", photo: true });
    expect((await profile(other.id)).data).not.toBeNull();

    // Comme la suppression d'un compte : ses arbres d'abord, puis le compte, et le profil part avec lui.
    await sql("delete from public.plantations where user_id = $1", [other.id]);
    await sql("delete from auth.users where id = $1", [other.id]);

    expect((await profile(other.id)).data).toBeNull();
  });

  it("n'existe pas sans arbre approuvé, ni pour un identifiant inconnu", async () => {
    await plant({ status: "pending" });
    await plant({ status: "rejected" });

    expect((await profile(planter)).data).toBeNull();
    expect((await profile(randomUUID())).data).toBeNull();
  });

  it("ne rend ni e-mail, ni rôle, ni état du compte", async () => {
    await plant();
    const email = (await sql<{ email: string }>("select email from auth.users where id = $1", [planter]))[0]!.email;

    const { data } = await visitor.from("public_profiles").select("*").eq("id", planter).limit(1).maybeSingle();

    expect(JSON.stringify(data)).not.toContain(email);
    for (const key of ["email", "role", "roles", "status", "preferred_locale", "phone"]) {
      expect(Object.keys(data ?? {})).not.toContain(key);
    }
  });
});
