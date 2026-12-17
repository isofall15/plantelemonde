/**
 * Statistiques officielles : ce qu'un visiteur lit est exactement ce que donnerait un comptage
 * direct des arbres approuvés, sans que ces arbres soient jamais parcourus.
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
  sql,
  type Actor,
  type PlantationStatus,
} from "./helpers/db";

type Summary = { trees: number; planters: number; week: number; countries: number };
type Point = { start: string; trees: number };
type Overview = {
  summary: Summary;
  continents: { code: string; trees: number }[];
  species: { id: number; trees: number }[];
  countries: { code: string; trees: number; rank: number }[];
  series: Record<"day" | "week" | "month", Point[]>;
};
type Ranking = { total: number; rows: { code: string; trees: number; rank: number }[] };

let planters: Actor[];
let moderator: Actor;

const visitor = anonClient();

async function summary(today?: string): Promise<Summary> {
  const { data, error } = await visitor.rpc("statistics_summary", today ? { p_today: today } : {});
  if (error) throw new Error(error.message);
  return data as Summary;
}

async function overview(today?: string): Promise<Overview> {
  const { data, error } = await visitor.rpc("statistics_overview", today ? { p_today: today } : {});
  if (error) throw new Error(error.message);
  return data as Overview;
}

async function ranking(page: number, size: number): Promise<Ranking> {
  const { data, error } = await visitor.rpc("statistics_countries", { p_page: page, p_size: size });
  if (error) throw new Error(error.message);
  return data as Ranking;
}

beforeAll(async () => {
  [moderator, ...planters] = await Promise.all([createActor(["moderator"]), createActor(), createActor(), createActor()]);
  await sql("select public.rebuild_stats()");
});

beforeEach(async () => {
  await sql("delete from public.plantations where user_id = any($1::uuid[])", [planters.map((p) => p.id)]);
});

afterAll(async () => {
  await cleanup();
  await sql("select public.rebuild_stats()");
  await closePool();
});

const setStatus = (id: string, status: PlantationStatus) =>
  sql("update public.plantations set status = $2 where id = $1", [id, status]);

describe("le compteur public", () => {
  it("passe de N à N+1 quand une plantation est approuvée", async () => {
    const id = await insertPlantation(planters[0]!.id);
    const before = (await summary()).trees;

    const { error } = await moderator.client.from("plantations").update({ status: "approved" }).eq("id", id);

    expect(error).toBeNull();
    expect((await summary()).trees).toBe(before + 1);
  });

  it.each(["pending", "rejected", "flagged"] as const)("ne compte pas une plantation %s", async (status) => {
    const before = await overview();

    await insertPlantation(planters[0]!.id, { status });

    expect(await overview()).toEqual(before);
  });

  it("redescend quand une plantation approuvée est supprimée", async () => {
    const id = await insertPlantation(planters[0]!.id, { status: "approved" });
    const before = (await summary()).trees;

    await sql("delete from public.plantations where id = $1", [id]);

    expect((await summary()).trees).toBe(before - 1);
  });

  it.each(["rejected", "flagged"] as const)("redescend quand une plantation approuvée devient %s", async (status) => {
    const id = await insertPlantation(planters[0]!.id, { status: "approved" });
    const before = (await summary()).trees;

    await setStatus(id, status);

    expect((await summary()).trees).toBe(before - 1);
  });

  it("compte une personne une seule fois parmi les planteurs", async () => {
    const before = (await summary()).planters;

    await insertPlantation(planters[1]!.id, { status: "approved" });
    expect((await summary()).planters).toBe(before + 1);

    await insertPlantation(planters[1]!.id, { status: "approved" });
    expect((await summary()).planters).toBe(before + 1);
  });
});

describe("les périodes", () => {
  // Un mercredi d'il y a quelques semaines : la semaine et le mois sont calculés autour de lui.
  const reference = new Date(`${daysFromToday(-70)}T00:00:00Z`);
  reference.setUTCDate(reference.getUTCDate() + ((3 - reference.getUTCDay() + 7) % 7));
  const day = (offset: number) => new Date(reference.getTime() + offset * 86_400_000).toISOString().slice(0, 10);
  const today = day(0);
  const monday = day(-2);

  it("rend 30 jours, 12 semaines et 12 mois, du plus ancien au plus récent", async () => {
    const { series } = await overview(today);

    expect(series.day).toHaveLength(30);
    expect(series.day[0]!.start).toBe(day(-29));
    expect(series.day[29]!.start).toBe(today);

    expect(series.week).toHaveLength(12);
    expect(series.week[11]!.start).toBe(monday);
    expect(series.week[0]!.start).toBe(day(-2 - 77));

    expect(series.month).toHaveLength(12);
    expect(series.month[11]!.start).toBe(`${today.slice(0, 7)}-01`);
    expect(new Set(series.month.map((point) => point.start.slice(8)))).toEqual(new Set(["01"]));
  });

  it.each([
    ["le lundi", -2, 1],
    ["le dimanche", 4, 1],
    ["le dimanche précédent", -3, 0],
    ["le lundi suivant", 5, 0],
  ])("« cette semaine » compte un arbre planté %s : %i", async (_label, offset, expected) => {
    const before = (await summary(today)).week;

    await insertPlantation(planters[0]!.id, { status: "approved", plantedOn: day(offset) });

    expect((await summary(today)).week - before).toBe(expected);
  });

  it("range un arbre dans son jour, sa semaine et son mois", async () => {
    const before = (await overview(today)).series;

    await insertPlantation(planters[0]!.id, { status: "approved", plantedOn: monday });

    const after = (await overview(today)).series;
    const moved = (period: "day" | "week" | "month") =>
      after[period].flatMap((point, index) =>
        point.trees === before[period][index]!.trees ? [] : [[point.start, point.trees - before[period][index]!.trees]],
      );
    expect(moved("day")).toEqual([[monday, 1]]);
    expect(moved("week")).toEqual([[monday, 1]]);
    expect(moved("month")).toEqual([[`${monday.slice(0, 7)}-01`, 1]]);
  });
});

describe("le classement des pays", () => {
  it("se lit par pages, sans trou ni doublon", async () => {
    for (const country of ["SN", "GM", "FR", "BR", "JP"]) {
      await insertPlantation(planters[0]!.id, { status: "approved", country });
    }

    const all = await ranking(1, 50);
    const paged: Ranking["rows"] = [];
    for (let page = 1; page <= Math.ceil(all.total / 2); page += 1) paged.push(...(await ranking(page, 2)).rows);

    expect(paged).toEqual(all.rows);
    expect(new Set(paged.map((row) => row.code)).size).toBe(all.total);
  });

  it("donne le même rang aux ex æquo et saute les rangs suivants", async () => {
    const { rows } = await ranking(1, 50);

    for (const row of rows) {
      expect(row.rank).toBe(1 + rows.filter((other) => other.trees > row.trees).length);
    }
  });

  it("au-delà de la dernière page, ne rend aucune ligne mais garde le total", async () => {
    await insertPlantation(planters[0]!.id, { status: "approved" });

    const beyond = await ranking(100_000, 20);

    expect(beyond.rows).toEqual([]);
    expect(beyond.total).toBeGreaterThan(0);
  });

  it.each([
    ["une taille démesurée", 1, 100_000],
    ["une taille nulle", 1, 0],
    ["une page négative", -5, 10],
  ])("borne %s", async (_label, page, size) => {
    const { rows } = await ranking(page, size);

    expect(rows.length).toBeLessThanOrEqual(50);
  });
});

describe("les droits", () => {
  it("un visiteur ne peut pas lire les déclarations, et lit pourtant les statistiques", async () => {
    const { error } = await visitor.from("plantations").select("id").limit(1);
    expectPermissionDenied(error);

    await expect(overview()).resolves.toHaveProperty("summary");
  });

  it("aucune de ces fonctions ne mentionne la table des déclarations, ni ne change de droits", async () => {
    const functions = await sql<{ name: string; source: string; definer: boolean }>(
      `select proname as name, prosrc as source, prosecdef as definer
         from pg_proc
        where pronamespace = 'public'::regnamespace and proname like 'statistics\\_%'
        order by proname`,
    );

    expect(functions.map((f) => f.name)).toEqual(["statistics_countries", "statistics_overview", "statistics_summary"]);
    for (const f of functions) {
      expect(f.source, f.name).not.toMatch(/plantations/i);
      expect(f.definer, f.name).toBe(false);
    }
  });
});

describe("invariant : chaque chiffre est celui d’un comptage direct", () => {
  const statuses: PlantationStatus[] = ["pending", "approved", "rejected", "flagged"];
  const countries = ["SN", "GM", "FR", "BR", "JP", "AU", "CA", "IN", "KE", "MA", "ML", "GN"];
  const trees = ["mango", "baobab", "cashew", "neem", "oak"];

  function random(seed: number) {
    let state = seed;
    return () => {
      state = (state * 1_664_525 + 1_013_904_223) % 2 ** 32;
      return state / 2 ** 32;
    };
  }

  const count = async (where: string, values: unknown[] = []) =>
    Number((await sql<{ n: string }>(`select count(*) as n from public.plantations where status = 'approved' ${where}`, values))[0]!.n);

  it.each([7, 8])("sur un jeu de données aléatoire (série %i)", async (seed) => {
    const next = random(seed);
    const pick = <T>(values: T[]) => values[Math.floor(next() * values.length)]!;
    const ids: string[] = [];

    for (let step = 0; step < 160; step += 1) {
      const roll = next();
      if (ids.length === 0 || roll < 0.55) {
        ids.push(
          await insertPlantation(pick(planters).id, {
            status: pick(statuses),
            country: pick(countries),
            tree: pick(trees),
            plantedOn: daysFromToday(-Math.floor(next() * 300) - 1),
          }),
        );
      } else if (roll < 0.9) {
        await setStatus(pick(ids), pick(statuses));
      } else {
        const [id] = ids.splice(Math.floor(next() * ids.length), 1);
        await sql("delete from public.plantations where id = $1", [id]);
      }
    }

    const today = daysFromToday(0);
    const read = await overview(today);

    expect(read.summary).toEqual({
      trees: await count(""),
      planters: Number((await sql<{ n: string }>("select count(distinct user_id) as n from public.plantations where status = 'approved'"))[0]!.n),
      week: await count("and planted_on between date_trunc('week', $1::timestamp)::date and date_trunc('week', $1::timestamp)::date + 6", [today]),
      countries: Number((await sql<{ n: string }>("select count(distinct country_code) as n from public.plantations where status = 'approved'"))[0]!.n),
    });
    expect(await summary(today)).toEqual(read.summary);

    const grouped = async (column: string) =>
      sql<{ key: string; n: string }>(
        `select ${column}::text as key, count(*) as n from public.plantations
          where status = 'approved' group by ${column}`,
      );

    const continents = await grouped("continent_code");
    expect(Object.fromEntries(read.continents.map((row) => [row.code, row.trees]))).toEqual(
      Object.fromEntries(continents.map((row) => [row.key, Number(row.n)])),
    );

    const species = (await grouped("tree_type_id"))
      .map((row) => ({ id: Number(row.key), trees: Number(row.n) }))
      .sort((left, right) => right.trees - left.trees || left.id - right.id)
      .slice(0, 8);
    expect(read.species.map(({ id, trees: n }) => ({ id, trees: n }))).toEqual(species);

    const byCountry = (await grouped("country_code"))
      .map((row) => ({ code: row.key, trees: Number(row.n) }))
      .sort((left, right) => right.trees - left.trees || (left.code < right.code ? -1 : 1));
    const ranked = byCountry.map((row) => ({ ...row, rank: 1 + byCountry.filter((other) => other.trees > row.trees).length }));
    expect(read.countries.map(({ code, trees: n, rank }) => ({ code, trees: n, rank }))).toEqual(ranked.slice(0, 10));
    const all = await ranking(1, 50);
    expect(all.total).toBe(ranked.length);
    expect(all.rows.map(({ code, trees: n, rank }) => ({ code, trees: n, rank }))).toEqual(ranked.slice(0, 50));

    for (const [period, length] of [["day", "1 day"], ["week", "1 week"], ["month", "1 month"]] as const) {
      for (const point of read.series[period]) {
        const direct = await count(`and planted_on >= $1::date and planted_on < ($1::date + interval '${length}')::date`, [point.start]);
        expect(point.trees, `${period} ${point.start}`).toBe(direct);
      }
    }
  });
});
