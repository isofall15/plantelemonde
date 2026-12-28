/**
 * Les totaux de visite dans la base : ce qu'ils additionnent, et que seul le serveur y touche.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { closePool, sql } from "./helpers/db";

const count = (page: string, visit: boolean, visitor: boolean) =>
  sql("select public.count_visit($1, $2, $3, 'google', 'SN', 'phone')", [page, visit, visitor]);

const today = () =>
  sql<{ metric: string; key: string; total: number }>(
    "select metric, key, total from public.visit_counts where day = (now() at time zone 'utc')::date order by metric, key",
  );

const summary = async (limit: number) => {
  const [row] = await sql<{ summary: { days: unknown[]; shares: { metric: string; key: string; total: number }[] } }>(
    "select public.visit_summary((now() at time zone 'utc')::date, $1) as summary",
    [limit],
  );
  return row!.summary;
};

beforeEach(() => sql("delete from public.visit_counts"));

afterAll(async () => {
  await sql("delete from public.visit_counts");
  await closePool();
});

describe("statistiques de visite", () => {
  it("additionne les pages vues, et les visites seulement à leur première page", async () => {
    await count("home", true, true);
    await count("map", false, false);
    await count("home", true, false);

    expect(await today()).toEqual([
      { metric: "country", key: "SN", total: 2 },
      { metric: "device", key: "phone", total: 2 },
      { metric: "source", key: "google", total: 2 },
      { metric: "view", key: "home", total: 2 },
      { metric: "view", key: "map", total: 1 },
      { metric: "visit", key: "", total: 2 },
      { metric: "visitor", key: "", total: 1 },
    ]);
  });

  it("ne perd rien quand plusieurs pages arrivent ensemble", async () => {
    await Promise.all(Array.from({ length: 20 }, () => count("home", true, true)));
    expect((await today()).map((row) => row.total)).toEqual(Array<number>(6).fill(20));
  });

  it("rend les jours et les premiers de chaque répartition", async () => {
    await count("home", true, true);
    await count("map", false, false);
    await count("map", false, false);

    const { days, shares } = await summary(1);
    expect(days).toEqual([{ day: expect.any(String), views: 3, visits: 1, visitors: 1 }]);
    expect(shares.filter((share) => share.metric === "view")).toEqual([{ metric: "view", key: "map", total: 2 }]);
  });

  it("rend des listes vides sans aucune visite", async () => {
    expect(await summary(10)).toEqual({ days: [], shares: [] });
  });

  it.each(["anon", "authenticated"])("%s ne peut ni compter, ni lire, ni résumer", async (role) => {
    const [rights] = await sql<Record<string, boolean>>(
      `select has_table_privilege($1, 'public.visit_counts', 'SELECT') as lit,
              has_function_privilege($1, 'public.count_visit(text, boolean, boolean, text, text, text)', 'EXECUTE') as compte,
              has_function_privilege($1, 'public.visit_summary(date, integer)', 'EXECUTE') as resume`,
      [role],
    );
    expect(rights).toEqual({ lit: false, compte: false, resume: false });
  });

  it("le serveur ne peut écrire que par la fonction de comptage", async () => {
    const [rights] = await sql<Record<string, boolean>>(
      `select has_table_privilege('service_role', 'public.visit_counts', 'INSERT') as ajoute,
              has_table_privilege('service_role', 'public.visit_counts', 'UPDATE') as modifie,
              has_table_privilege('service_role', 'public.visit_counts', 'DELETE') as efface`,
    );
    expect(rights).toEqual({ ajoute: false, modifie: false, efface: false });
  });
});
