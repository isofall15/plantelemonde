/**
 * Test de charge léger de la galerie : 100 000 arbres approuvés avec leur photo, répartis entre 2 000
 * planteurs, 6 pays et toutes les espèces. Tout se passe dans une transaction annulée à la fin :
 * rien ne reste en base, et les compteurs ne bougent pas.
 *
 * Les limites sont celles de docs/DECISIONS.md (D-062), larges de plusieurs fois le temps mesuré pour
 * tenir sur une machine de CI chargée. Elles attrapent une perte d'index ou un plan qui dérape, pas
 * une variation de quelques dizaines de millisecondes.
 */
import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { closePool, pool } from "./helpers/db";

const TREES = 100_000;
const PLANTERS = 2_000;
const MARK = "charge-galerie";

let client: PoolClient;
let planter: string;
let tree: number;

beforeAll(async () => {
  client = await pool.connect();
  await client.query("begin");
  // Sans les déclencheurs ni les clés étrangères : seules les lectures sont mesurées ici.
  await client.query("set local session_replication_role = replica");

  await client.query(
    `insert into public.profiles (id, first_name, last_name, country_code, status)
     select gen_random_uuid(), 'Planteur', 'N' || n, 'SN', (case when n % 40 = 0 then 'suspended' else 'active' end)::public.profile_status
       from generate_series(1, $1) as n`,
    [PLANTERS],
  );
  planter = (
    await client.query<{ id: string }>(
      "select id from public.profiles where last_name ~ '^N[0-9]+$' and status = 'active' order by id limit 1",
    )
  ).rows[0]!.id;

  await client.query(
    `with owners as (
       select id, row_number() over (order by id) as rank from public.profiles where last_name ~ '^N[0-9]+$'
     ), species as (
       select id, row_number() over (order by id) as rank from public.tree_types where is_active
     ), countries as (
       select * from (values (1, 'SN', 'AF'), (2, 'GM', 'AF'), (3, 'FR', 'EU'), (4, 'ML', 'AF'), (5, 'GN', 'AF'), (6, 'IN', 'AS'))
         as c(rank, code, continent)
     )
     insert into public.plantations
       (client_id, user_id, tree_type_id, country_code, continent_code, city, latitude, longitude,
        public_location, location_source, planted_on, message, status)
     select gen_random_uuid(), o.id, s.id, c.code, c.continent, 'Ville' || (n % 500),
            14.5, -16.8,
            extensions.st_snaptogrid(extensions.st_setsrid(extensions.st_makepoint(-16.8, 14.5), 4326), 0.01)::extensions.geography,
            'gps', current_date - (n % 300), $2, 'approved'
       from generate_series(1, $1) as n
       join owners o on o.rank = 1 + (n % $3)
       join species s on s.rank = 1 + (n % (select count(*) from species))
       join countries c on c.rank = 1 + (n % 6)`,
    [TREES, MARK, PLANTERS],
  );
  await client.query(
    `insert into public.plantation_photos
       (plantation_id, storage_path, thumbnail_path, medium_path, dominant_color, width, height, size_bytes)
     select id, id || '-960.webp', id || '-480.webp', id || '-960.webp', '#2e9e65', 960, 720, 40000
       from public.plantations where message = $1`,
    [MARK],
  );
  // Statistiques à jour avant la jointure : une table gonflée par les passages précédents, puis analysée
  // vide, est estimée à une ligne, et la jointure en boucles imbriquées durerait alors des heures.
  await client.query("analyze public.plantations");
  await client.query("analyze public.plantation_photos");
  await client.query(
    `update public.plantations p set primary_photo_id = ph.id
       from public.plantation_photos ph where ph.plantation_id = p.id and p.message = $1`,
    [MARK],
  );
  tree = (await client.query<{ tree_type_id: number }>("select tree_type_id from public.plantations where message = $1 limit 1", [MARK]))
    .rows[0]!.tree_type_id;
  await client.query("analyze public.plantations");
  await client.query("analyze public.plantation_photos");
  await client.query("analyze public.profiles");
}, 300_000);

afterAll(async () => {
  if (client) {
    await client.query("rollback");
    client.release();
  }
  await closePool();
});

type Page = { items: unknown[]; more: boolean };

/** Le temps médian de cinq appels, et la dernière réponse. */
async function measure(filters: object, position: { date?: string; id?: string; skip?: number } = {}) {
  const durations: number[] = [];
  let page: Page | undefined;
  for (let run = 0; run < 5; run++) {
    const start = performance.now();
    const { rows } = await client.query<{ page: Page }>(
      "select public.gallery_page($1::jsonb, 12, $2::date, $3::uuid, $4::integer) as page",
      [JSON.stringify(filters), position.date ?? null, position.id ?? null, position.skip ?? 0],
    );
    durations.push(performance.now() - start);
    page = rows[0]!.page;
  }
  durations.sort((left, right) => left - right);
  return { milliseconds: Math.round(durations[2]!), page: page! };
}

describe(`avec ${TREES.toLocaleString("fr-FR")} arbres`, () => {
  type Position = { date?: string; id?: string; skip?: number };
  const cases: readonly (readonly [string, () => readonly [object, Position], number])[] = [
    ["la première page", () => [{}, {}], 500],
    ["la première page, du plus ancien", () => [{ sort: "old" }, {}], 500],
    ["la page 50, par décalage", () => [{}, { skip: 49 * 12 }], 700],
    ["une page profonde, par curseur", () => [{}, { date: new Date(Date.now() - 200 * 86_400_000).toISOString().slice(0, 10), id: "80000000-0000-4000-8000-000000000000" }], 500],
    ["un pays", () => [{ country: "SN" }, {}], 500],
    ["un continent", () => [{ continent: "AF" }, {}], 500],
    ["une espèce", () => [{ tree }, {}], 500],
    ["un planteur", () => [{ planter }, {}], 300],
    ["une ville, au début de son nom", () => [{ q: "ville12" }, {}], 800],
    ["une espèce, au début d'un mot de son nom", () => [{ q: "man" }, {}], 1_500],
    ["un pays, par son nom", () => [{ q: "france" }, {}], 1_500],
  ];

  it.each(cases)("%s en moins de %s ms", async (name, args, limit) => {
    const [filters, position] = args();
    const { milliseconds, page } = await measure(filters, position);

    console.info(`galerie, ${name} : ${milliseconds} ms (${page.items.length} arbres)`);
    expect(page.items.length).toBeGreaterThan(0);
    expect(page.items.length).toBeLessThanOrEqual(12);
    expect(milliseconds).toBeLessThan(limit);
  }, 120_000);
});
