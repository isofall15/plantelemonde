/**
 * Test de charge léger de la carte : 100 000 arbres approuvés, la moitié serrés sur le Sénégal, la
 * moitié partout ailleurs. Tout se passe dans une transaction annulée à la fin : rien ne reste en
 * base, et les compteurs ne bougent pas.
 *
 * Les limites sont celles de docs/DECISIONS.md (D-059), larges de plusieurs fois le temps mesuré
 * pour tenir sur une machine de CI chargée. Elles attrapent une perte d'index ou un plan qui
 * dérape, pas une variation de quelques dizaines de millisecondes.
 */
import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { closePool, pool, treeTypeId } from "./helpers/db";

const TREES = 100_000;

let client: PoolClient;

beforeAll(async () => {
  const tree = await treeTypeId("mango");
  client = await pool.connect();
  await client.query("begin");
  // Sans les déclencheurs : les compteurs et les vérifications ligne à ligne ne sont pas mesurés ici.
  await client.query("set local session_replication_role = replica");
  await client.query(
    `insert into public.plantations
       (client_id, tree_type_id, country_code, continent_code, latitude, longitude,
        public_location, location_source, planted_on, status)
     select gen_random_uuid(), $1, 'SN', 'AF', latitude, longitude,
            extensions.st_snaptogrid(
              extensions.st_setsrid(extensions.st_makepoint(longitude, latitude), 4326), 0.01
            )::extensions.geography,
            'gps', current_date - (n % 300), 'approved'
       from (
         select n,
                case when n % 2 = 0 then 12.5 + random() * 4 else -55 + random() * 120 end as latitude,
                case when n % 2 = 0 then -17.5 + random() * 6 else -179 + random() * 358 end as longitude
           from generate_series(1, $2) as n
       ) as points`,
    [tree, TREES],
  );
  await client.query("analyze public.plantations");
}, 180_000);

afterAll(async () => {
  if (client) {
    await client.query("rollback");
    client.release();
  }
  await closePool();
});

type View = { mode: string; total: number; items: unknown[] };

/** Le temps médian de cinq appels, et la dernière réponse. */
async function measure(box: [number, number, number, number], zoom: number, filters: object = {}) {
  const durations: number[] = [];
  let view: View | undefined;
  for (let run = 0; run < 5; run++) {
    const start = performance.now();
    const { rows } = await client.query<{ view: View }>(
      "select public.plantations_in_bbox($1, $2, $3, $4, $5, $6) as view",
      [...box, zoom, JSON.stringify(filters)],
    );
    durations.push(performance.now() - start);
    view = rows[0]!.view;
  }
  durations.sort((left, right) => left - right);
  return { milliseconds: Math.round(durations[2]!), view: view! };
}

describe(`avec ${TREES.toLocaleString("fr-FR")} arbres`, () => {
  it.each([
    ["le monde entier", [-180, -85, 180, 85], 2, {}, 3_000],
    ["un pays", [-18, 12, -11, 17], 6, {}, 2_000],
    ["un pays, plantations du dernier mois", [-18, 12, -11, 17], 6, { recent: true }, 1_500],
    ["une région, en groupes", [-17, 14, -16, 15], 10, {}, 700],
    ["un quartier, en points", [-16.9, 14.6, -16.6, 14.8], 13, {}, 300],
  ] as const)("%s en moins de %s", async (name, box, zoom, filters, limit) => {
    const { milliseconds, view } = await measure([...box], zoom, filters);

    console.info(`carte, ${name} : ${milliseconds} ms (${view.total} arbres, ${view.items.length} éléments)`);
    expect(view.total).toBeGreaterThan(0);
    expect(view.items.length).toBeLessThanOrEqual(300);
    expect(milliseconds).toBeLessThan(limit);
  }, 120_000);
});
