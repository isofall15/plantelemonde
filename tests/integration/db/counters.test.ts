/**
 * Invariant : à tout moment, les compteurs agrégés sont égaux aux comptages réels.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  anonClient,
  cleanup,
  closePool,
  createActor,
  daysFromToday,
  expectPermissionDenied,
  insertPlantation,
  pool,
  service,
  sql,
  type Actor,
  type PlantationStatus,
} from "./helpers/db";

let planters: Actor[];
let admin: Actor;
let moderator: Actor;

beforeAll(async () => {
  [admin, moderator, ...planters] = await Promise.all([
    createActor(["admin"]),
    createActor(["moderator"]),
    createActor(),
    createActor(),
    createActor(),
  ]);
  await sql("select public.rebuild_stats()");
});

beforeEach(async () => {
  await sql("delete from public.plantations where user_id = any($1::uuid[])", [
    planters.map((p) => p.id),
  ]);
});

afterAll(async () => {
  await cleanup();
  await sql("select public.rebuild_stats()");
  await closePool();
});

type Drift = { counter: string; key: string; stored: string; actual: string };

/** Liste les compteurs qui s'écartent d'un comptage direct. Vide = tout est juste. */
function drift() {
  return sql<Drift>(`
    with approved as (select * from public.plantations where status = 'approved'),
    stored as (
      select 'total' as counter, '' as key, approved_count as n from public.stats_global
      union all select 'planteurs', '', planters_count from public.stats_global
      union all select 'continent', continent_code, approved_count from public.stats_by_continent
      union all select 'pays', country_code, approved_count from public.stats_by_country
      union all select 'arbre', tree_type_id::text, approved_count from public.stats_by_tree_type
      union all select 'jour', day::text, approved_count from public.stats_daily
      union all select 'profil', id::text, approved_trees_count from public.profiles
    ),
    actual as (
      select 'total' as counter, '' as key, count(*) as n from approved
      union all select 'planteurs', '', count(distinct user_id) from approved
      union all select 'continent', continent_code, count(*) from approved group by 2
      union all select 'pays', country_code, count(*) from approved group by 2
      union all select 'arbre', tree_type_id::text, count(*) from approved group by 2
      union all select 'jour', planted_on::text, count(*) from approved group by 2
      union all select 'profil', user_id::text, count(*) from approved
                 where user_id is not null group by 2
    )
    select counter, key,
           coalesce(stored.n, 0)::text as stored, coalesce(actual.n, 0)::text as actual
      from stored full join actual using (counter, key)
     where coalesce(stored.n, 0) <> coalesce(actual.n, 0)
  `);
}

const setStatus = (id: string, status: PlantationStatus) =>
  sql("update public.plantations set status = $2 where id = $1", [id, status]);

const total = async () =>
  Number(
    (await sql<{ n: string }>("select approved_count as n from public.stats_global"))[0]?.n ?? 0,
  );

/** Suite pseudo-aléatoire reproductible : un échec se rejoue à l'identique. */
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) % 2 ** 32;
    return state / 2 ** 32;
  };
}

describe("transitions", () => {
  it.each(["pending", "rejected", "flagged"] as const)(
    "une plantation %s n'est pas comptée",
    async (status) => {
      const before = await total();
      await insertPlantation(planters[0]!.id, { status });
      expect(await total()).toBe(before);
      expect(await drift()).toEqual([]);
    },
  );

  it("l'approbation ajoute un, quitter l'état approuvé retire un", async () => {
    const before = await total();
    const id = await insertPlantation(planters[0]!.id);
    await setStatus(id, "approved");
    expect(await total()).toBe(before + 1);
    await setStatus(id, "flagged");
    expect(await total()).toBe(before);
    expect(await drift()).toEqual([]);
  });

  it("approuver deux fois ne compte qu'une fois", async () => {
    const before = await total();
    const id = await insertPlantation(planters[0]!.id);
    await setStatus(id, "approved");
    await setStatus(id, "approved");
    expect(await total()).toBe(before + 1);
    expect(await drift()).toEqual([]);
  });

  it("supprimer une plantation approuvée décrémente", async () => {
    const before = await total();
    const id = await insertPlantation(planters[0]!.id, { status: "approved" });
    await sql("delete from public.plantations where id = $1", [id]);
    expect(await total()).toBe(before);
    expect(await drift()).toEqual([]);
  });

  it("changer le pays, l'espèce ou la date d'un arbre approuvé déplace les compteurs", async () => {
    const id = await insertPlantation(planters[0]!.id, { status: "approved" });
    await sql(
      `update public.plantations
          set country_code = 'FR',
              tree_type_id = (select id from public.tree_types where slug = 'oak'),
              planted_on = $2
        where id = $1`,
      [id, daysFromToday(-10)],
    );
    expect(await drift()).toEqual([]);
  });

  it("changer le planteur d'un arbre approuvé déplace son compte", async () => {
    const id = await insertPlantation(planters[0]!.id, { status: "approved" });
    await sql("update public.plantations set user_id = $2 where id = $1", [id, planters[1]!.id]);
    expect(await drift()).toEqual([]);
  });

  it("une transaction annulée n'a pas bougé les compteurs", async () => {
    const id = await insertPlantation(planters[0]!.id);
    const before = await total();
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("update public.plantations set status = 'approved' where id = $1", [id]);
      await client.query("rollback");
    } finally {
      client.release();
    }
    expect(await total()).toBe(before);
    expect(await drift()).toEqual([]);
  });

  it("l'approbation faite par un modérateur, avec son jeton, compte aussi", async () => {
    const before = await total();
    const id = await insertPlantation(planters[0]!.id);
    const { error } = await moderator.client
      .from("plantations")
      .update({ status: "approved" })
      .eq("id", id);
    expect(error).toBeNull();
    expect(await total()).toBe(before + 1);
    expect(await drift()).toEqual([]);
  });
});

describe("comptes supprimés", () => {
  it("les arbres approuvés restent comptés, le planteur ne l'est plus", async () => {
    const leaving = await createActor();
    await insertPlantation(leaving.id, { status: "approved" });
    await insertPlantation(leaving.id, { status: "approved" });
    expect(await drift()).toEqual([]);

    const before = await total();
    await sql("delete from auth.users where id = $1", [leaving.id]);
    expect(await total()).toBe(before);
    expect(await drift()).toEqual([]);

    await sql("delete from public.plantations where user_id is null and status = 'approved'");
    expect(await drift()).toEqual([]);
  });
});

describe("invariant", () => {
  const statuses: PlantationStatus[] = ["pending", "approved", "rejected", "flagged"];
  const countries = ["SN", "GM", "FR", "BR", "JP", "AU", "CA"];
  const trees = ["mango", "baobab", "cashew", "neem"];

  it.each([1, 2, 3])("tient après 150 opérations aléatoires (série %i)", async (seed) => {
    const next = random(seed);
    const pick = <T>(values: T[]) => values[Math.floor(next() * values.length)]!;
    const ids: string[] = [];

    for (let step = 0; step < 150; step += 1) {
      const roll = next();
      if (ids.length === 0 || roll < 0.3) {
        ids.push(
          await insertPlantation(pick(planters).id, {
            status: pick(statuses),
            country: pick(countries),
            tree: pick(trees),
            plantedOn: daysFromToday(-Math.floor(next() * 20) - 1),
          }),
        );
      } else if (roll < 0.85) {
        await setStatus(pick(ids), pick(statuses));
      } else {
        const [id] = ids.splice(Math.floor(next() * ids.length), 1);
        await sql("delete from public.plantations where id = $1", [id]);
      }
    }
    expect(await drift()).toEqual([]);
  });

  it("tient quand les mêmes plantations changent d'état en parallèle", async () => {
    const next = random(42);
    const ids = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        insertPlantation(planters[i % planters.length]!.id, { country: countries[i % 7] }),
      ),
    );
    await Promise.all(
      Array.from({ length: 300 }, () =>
        setStatus(
          ids[Math.floor(next() * ids.length)]!,
          statuses[Math.floor(next() * statuses.length)]!,
        ),
      ),
    );
    expect(await drift()).toEqual([]);
  });

  it("tient quand la même plantation est approuvée vingt fois en même temps", async () => {
    const before = await total();
    const id = await insertPlantation(planters[0]!.id);
    await Promise.all(Array.from({ length: 20 }, () => setStatus(id, "approved")));
    expect(await total()).toBe(before + 1);
    expect(await drift()).toEqual([]);
  });
});

describe("rebuild_stats", () => {
  const corrupt = async () => {
    await insertPlantation(planters[0]!.id, { status: "approved" });
    await insertPlantation(planters[1]!.id, { status: "approved", country: "FR" });
    await sql("update public.stats_global set approved_count = 987, planters_count = 0");
    await sql("update public.stats_by_country set approved_count = 654");
    await sql(
      "insert into public.stats_daily values ('1990-01-01', 5) on conflict (day) do nothing",
    );
    await sql("update public.profiles set approved_trees_count = 321 where id = $1", [
      planters[2]!.id,
    ]);
    expect(await drift()).not.toEqual([]);
  };

  it("remet tous les compteurs d'aplomb quand un administrateur l'appelle", async () => {
    await corrupt();
    const { error } = await admin.client.rpc("rebuild_stats");
    expect(error).toBeNull();
    expect(await drift()).toEqual([]);
  });

  it("peut être appelée par le serveur", async () => {
    await corrupt();
    const { error } = await service.rpc("rebuild_stats");
    expect(error).toBeNull();
    expect(await drift()).toEqual([]);
  });

  it.each([
    ["un visiteur", () => anonClient()],
    ["un utilisateur", () => planters[0]!.client],
    ["un modérateur", () => moderator.client],
  ])("est refusée à %s", async (_label, client) => {
    await corrupt();
    const { error } = await client().rpc("rebuild_stats");
    expectPermissionDenied(error);
    expect(await drift()).not.toEqual([]);
    await sql("select public.rebuild_stats()");
  });
});
