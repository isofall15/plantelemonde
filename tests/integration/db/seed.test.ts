import { readFileSync } from "node:fs";

import { afterAll, describe, expect, it } from "vitest";

import { anonClient, closePool, PASSWORD, pool, sql } from "./helpers/db";

afterAll(closePool);

describe("référentiels", () => {
  it("les sept continents, avec leurs noms en français et en anglais", async () => {
    const rows = await sql(
      `select code, names->>'fr' as fr, names->>'en' as en
         from public.continents where code ~ '^(AF|AN|AS|EU|NA|OC|SA)$' order by code`,
    );
    expect(rows).toEqual([
      { code: "AF", fr: "Afrique", en: "Africa" },
      { code: "AN", fr: "Antarctique", en: "Antarctica" },
      { code: "AS", fr: "Asie", en: "Asia" },
      { code: "EU", fr: "Europe", en: "Europe" },
      { code: "NA", fr: "Amérique du Nord", en: "North America" },
      { code: "OC", fr: "Océanie", en: "Oceania" },
      { code: "SA", fr: "Amérique du Sud", en: "South America" },
    ]);
  });

  it("les 249 pays et territoires de la norme ISO 3166-1", async () => {
    expect(await sql("select count(*)::int as n from public.countries")).toEqual([{ n: 249 }]);
  });

  it("chaque pays a un nom dans les deux langues, et ce n'est pas son code", async () => {
    expect(
      await sql(
        `select code from public.countries
          where coalesce(names->>'fr', code) = code or coalesce(names->>'en', code) = code`,
      ),
    ).toEqual([]);
  });

  it.each([
    ["SN", "AF"],
    ["GM", "AF"],
    ["FR", "EU"],
    ["JP", "AS"],
    ["CA", "NA"],
    ["BR", "SA"],
    ["AU", "OC"],
    ["AQ", "AN"],
  ])("%s est rattaché à %s", async (country, continent) => {
    expect(await sql("select continent_code from public.countries where code = $1", [country])).toEqual([
      { continent_code: continent },
    ]);
  });

  it.each([
    "Manguier",
    "Anacardier",
    "Neem",
    "Baobab",
    "Palétuvier",
    "Filao",
    "Acacia",
    "Moringa",
    "Teck",
    "Cocotier",
    "Oranger",
    "Citronnier",
    "Avocatier",
    "Olivier",
    "Bambou",
    "Chêne",
    "Pin",
    "Cèdre",
    "Autre",
  ])("le type d'arbre « %s » existe et est actif", async (name) => {
    expect(
      await sql("select is_active from public.tree_types where names->>'fr' = $1", [name]),
    ).toEqual([{ is_active: true }]);
  });

  it("une seule option « Autre »", async () => {
    expect(await sql("select slug from public.tree_types where is_other")).toEqual([
      { slug: "other" },
    ]);
  });
});

const accounts = [
  ["utilisateur@plantelemonde.test", ["user"]],
  ["planteur@plantelemonde.test", ["user", "planter"]],
  ["moderateur@plantelemonde.test", ["user", "moderator"]],
  ["admin@plantelemonde.test", ["user", "admin"]],
  ["superadmin@plantelemonde.test", ["user", "superadmin"]],
] as const;

describe("comptes de test locaux", () => {
  it.each(accounts)("%s se connecte avec le mot de passe documenté", async (email) => {
    const { error } = await anonClient().auth.signInWithPassword({ email, password: PASSWORD });
    expect(error).toBeNull();
  });

  it.each(accounts)("%s a les rôles %j", async (email, roles) => {
    const rows = await sql<{ role: string }>(
      `select r.role::text as role
         from public.user_roles r join auth.users u on u.id = r.user_id
        where u.email = $1 order by r.role`,
      [email],
    );
    expect(rows.map((row) => row.role)).toEqual(roles);
  });
});

describe("garde-fou contre la production", () => {
  const seed = readFileSync("supabase/seed.sql", "utf8");
  const block = seed.slice(seed.indexOf("-- DÉBUT comptes de test"), seed.indexOf("-- FIN comptes de test"));
  const emails = accounts.map(([email]) => email);

  /** Rejoue le bloc des comptes dans une transaction annulée, après avoir préparé la base. */
  async function replay(prepare: string[]) {
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("delete from auth.users where email = any($1::text[])", [emails]);
      for (const statement of prepare) await client.query(statement);
      await client.query(block);
      const { rows } = await client.query(
        "select count(*)::int as n from auth.users where email = any($1::text[])",
        [emails],
      );
      return rows[0].n as number;
    } finally {
      await client.query("rollback");
      client.release();
    }
  }

  it("le bloc est bien délimité dans seed.sql", () => {
    expect(block).toContain("auth.users");
  });

  it("sur la base locale, il crée les cinq comptes", async () => {
    expect(await replay([])).toBe(5);
  });

  it("avec le secret d'un projet hébergé, il ne crée rien", async () => {
    expect(await replay(["set local app.settings.jwt_secret = 'le-secret-d-un-projet-heberge'"])).toBe(0);
  });

  it("sans secret lisible, il ne crée rien", async () => {
    expect(await replay(["set local app.settings.jwt_secret = ''"])).toBe(0);
  });

  it("dès qu'une vraie adresse existe dans la base, il ne crée rien", async () => {
    expect(
      await replay([
        `insert into auth.users (id, email) values (gen_random_uuid(), 'personne@exemple.org')`,
      ]),
    ).toBe(0);
  });
});
