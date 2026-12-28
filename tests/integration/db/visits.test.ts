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

  it("efface les compteurs anti-abus périmés : une heure pour le comptage, sept jours ailleurs", async () => {
    // Des clés propres à cet essai : d'autres essais écrivent la même table.
    const clean = () => sql("delete from public.rate_limits where key like '%essai-purge%'");
    const entry = (route: string, name: string, age: string, blocked: string | null = null) =>
      sql(
        `insert into public.rate_limits (key, window_start, counter, blocked_until)
         values ($1, now() - $2::interval, 1, now() + $3::interval)`,
        [`POST /api/${route}|ip:essai-purge-${name}`, age, blocked],
      );
    const kept = async () =>
      (await sql<{ key: string }>("select key from public.rate_limits where key like '%essai-purge%' order by key")).map(
        (row) => row.key,
      );

    await clean();
    await entry("visits", "vieille", "2 hours");
    await entry("visits", "recente", "5 minutes");
    await entry("visits", "bloquee", "2 hours", "1 hour");
    await entry("autre", "vieille", "2 hours");
    // Sept jours : la plus longue fenêtre qu'accepte check_rate_limit.
    await entry("autre", "six-jours", "6 days");
    await entry("autre", "huit-jours", "8 days");
    await entry("autre", "huit-jours-bloquee", "8 days", "1 hour");
    await sql(
      "insert into public.rate_limits (key, window_start, counter) values ('auth.logIn|email:essai-purge', now() - interval '8 days', 1)",
    );

    await count("home", false, false);
    expect(await kept()).toHaveLength(8);

    await count("home", true, false);
    expect(await kept()).toEqual([
      "POST /api/autre|ip:essai-purge-huit-jours-bloquee",
      "POST /api/autre|ip:essai-purge-six-jours",
      "POST /api/autre|ip:essai-purge-vieille",
      "POST /api/visits|ip:essai-purge-bloquee",
      "POST /api/visits|ip:essai-purge-recente",
    ]);
    await clean();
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
