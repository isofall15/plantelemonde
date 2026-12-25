/**
 * Gardes valables pour tout le schéma, y compris les tables ajoutées par les prompts suivants.
 */
import { afterAll, describe, expect, it } from "vitest";

import { closePool, pool, sql } from "./helpers/db";

const tablesWithoutRls = `
  select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relkind in ('r', 'p')
     and not c.relrowsecurity
   order by 1`;

afterAll(closePool);

describe("garde RLS", () => {
  it("toutes les tables du schéma public ont la RLS activée", async () => {
    expect((await sql(tablesWithoutRls)).map((row) => row.relname)).toEqual([]);
  });

  it("détecterait une table créée sans RLS", async () => {
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("create table public.garde_sans_rls (id int)");
      const { rows } = await client.query(tablesWithoutRls);
      expect(rows.map((row) => row.relname)).toEqual(["garde_sans_rls"]);
    } finally {
      await client.query("rollback");
      client.release();
    }
  });
});

describe("défaut = refus", () => {
  it.each(["anon", "authenticated"])("une nouvelle table n'accorde rien à %s", async (role) => {
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query("create table public.garde_nouvelle (id int)");
      const { rows } = await client.query(
        `select privilege
           from unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) as privilege
          where has_table_privilege($1, 'public.garde_nouvelle', privilege)`,
        [role],
      );
      expect(rows).toEqual([]);
    } finally {
      await client.query("rollback");
      client.release();
    }
  });

  it.each(["anon", "authenticated"])("une nouvelle fonction n'est pas appelable par %s", async (role) => {
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query(
        "create function public.garde_fonction() returns int language sql as 'select 1'",
      );
      const { rows } = await client.query(
        "select has_function_privilege($1, 'public.garde_fonction()', 'EXECUTE') as allowed",
        [role],
      );
      expect(rows[0].allowed).toBe(false);
    } finally {
      await client.query("rollback");
      client.release();
    }
  });
});

describe("privilèges accordés", () => {
  // Un droit accordé sur une seule colonne compte aussi.
  const privilegesOf = (role: string) =>
    sql<{ relation: string; privilege: string }>(
      `select c.relname as relation, privilege
         from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
        cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) as privilege
        where n.nspname = 'public'
          and c.relkind in ('r', 'p', 'v', 'm')
          and case
                when privilege in ('SELECT', 'INSERT', 'UPDATE')
                  then has_any_column_privilege($1, c.oid, privilege)
                else has_table_privilege($1, c.oid, privilege)
              end
        order by 1, 2`,
      [role],
    );

  it("un visiteur anonyme ne peut que lire les données publiques", async () => {
    expect(await privilegesOf("anon")).toEqual(
      [
        // Seuls les articles publiés sont visibles (access-matrix.test.ts).
        "articles",
        "continents",
        "countries",
        // Passages rédigés des pages publiques : du texte structuré, jamais de HTML.
        "page_sections",
        // Les seules lignes visibles sont les partenaires actifs (public-pages.test.ts).
        "partners",
        // Liste fixe des catégories de la marketplace.
        "product_categories",
        "public_plantations",
        // Les seuls produits visibles sont les publiés d'une boutique ouverte (products.test.ts).
        "public_products",
        "public_profiles",
        // Les seules boutiques visibles sont celles dont l'abonnement court (shops.test.ts).
        "public_shops",
        "stats_by_continent",
        "stats_by_country",
        "stats_by_tree_type",
        "stats_daily",
        "stats_global",
        // Seules les fiches affichées sont visibles (access-matrix.test.ts).
        "team_members",
        "tree_types",
      ].map((relation) => ({ relation, privilege: "SELECT" })),
    );
  });

  it.each(["anon", "authenticated"])("%s ne peut écrire par aucune vue", async (role) => {
    const rows = await sql(
      `select c.relname, privilege
         from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
        cross join unnest(array['INSERT', 'UPDATE', 'DELETE']) as privilege
        where n.nspname = 'public'
          and c.relkind in ('v', 'm')
          and case
                when privilege = 'DELETE' then has_table_privilege($1, c.oid, privilege)
                else has_any_column_privilege($1, c.oid, privilege)
              end`,
      [role],
    );
    expect(rows).toEqual([]);
  });

  it.each(["anon", "authenticated"])("%s ne peut vider aucune table", async (role) => {
    const rows = await sql(
      `select c.relname
         from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public'
          and c.relkind in ('r', 'p')
          and has_table_privilege($1, c.oid, 'TRUNCATE')`,
      [role],
    );
    expect(rows).toEqual([]);
  });

  it("les fonctions du schéma public appelables depuis le navigateur sont connues", async () => {
    const rows = await sql<{ role: string; name: string }>(
      `select role, p.proname as name
         from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        cross join unnest(array['anon', 'authenticated']) as role
        where n.nspname = 'public'
          and has_function_privilege(role, p.oid, 'EXECUTE')
        order by 1, 2`,
    );
    // `rebuild_stats` vérifie elle-même que l'appelant est administrateur. Les fonctions
    // `statistics_*` sont publiques par nature : en lecture seule, avec les droits de l'appelant,
    // sur les compteurs agrégés (voir statistics.test.ts). Celles de la carte sont publiques
    // aussi : en lecture seule, sur les arbres approuvés et leur position arrondie (map.test.ts).
    // Celle de la galerie ne lit que les arbres approuvés qui ont une photo publiable, sans leur
    // position (gallery.test.ts). Les deux lectures de l'accueil ne montrent que ce que la galerie et
    // les profils publics montrent déjà (public-pages.test.ts). Les deux lectures du réseau social
    // ne portent que sur des arbres publiés : commentaires visibles et compteurs (social.test.ts).
    // Les deux lectures de la messagerie sont fermées aux visiteurs : elles ne rendent à une personne
    // que ses propres conversations, à partir de `auth.uid()` (messaging.test.ts). `is_shop_active`
    // ne répond que oui ou non, et `can_open_shop` que sur soi-même (shops.test.ts).
    const reading = [
      "featured_planters",
      "gallery_page",
      "is_shop_active",
      "latest_plantations",
      "map_cities",
      "plantation_comments",
      "plantations_in_bbox",
      // Liste de la marketplace : les produits visibles seulement (products.test.ts).
      "product_page",
      "social_counts",
      "statistics_countries",
      "statistics_overview",
      "statistics_summary",
    ];
    // `conversation_contexts` et `product_interactions` partent aussi de `auth.uid()` (products.test.ts).
    const signedIn = [
      ...reading,
      "can_open_shop",
      "conversation_contexts",
      "conversation_list",
      "conversation_view",
      "product_interactions",
      "rebuild_stats",
    ].sort();
    expect(rows).toEqual([
      ...reading.map((name) => ({ role: "anon", name })),
      ...signedIn.map((name) => ({ role: "authenticated", name })),
    ]);
  });
});

describe("fonctions", () => {
  it("le schéma private est fermé aux visiteurs anonymes", async () => {
    expect(await sql("select has_schema_privilege('anon', 'private', 'USAGE') as allowed")).toEqual([
      { allowed: false },
    ]);
  });

  it("aucune fonction du schéma private n'est exécutable par un visiteur anonyme", async () => {
    const rows = await sql(
      `select p.proname
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'private' and has_function_privilege('anon', p.oid, 'EXECUTE')`,
    );
    expect(rows).toEqual([]);
  });

  // Ces vues publiques lisent avec les droits de leur propriétaire, exprès : toute colonne
  // qu'on leur ajoute devient publique. Cette liste oblige à le décider.
  it.each([
    [
      "public_profiles",
      "approved_trees_count, avatar_path, bio, city, continent_code, country_code, created_at, first_name, id, last_name",
    ],
    [
      "public_plantations",
      "approved_at, city, continent_code, country_code, declared_at, id, message, other_tree_label, " +
        "photo_dominant_color, photo_height, photo_medium_path, photo_thumbnail_path, photo_width, " +
        "planted_on, planter_avatar_path, planter_first_name, planter_id, planter_last_name, " +
        "public_latitude, public_location, public_longitude, tree_type_id",
    ],
    ["public_shops", "address, city, country_code, description, id, logo_path, name, phone, verified"],
    [
      "public_products",
      "category_id, city, country_code, created_at, currency, description, id, name, photos, price, shop_id, " +
        "shop_name, whatsapp",
    ],
  ])("la vue publique %s montre ces colonnes, et aucune autre", async (view, columns) => {
    const [row] = await sql<{ columns: string }>(
      `select string_agg(column_name::text, ', ' order by column_name) as columns
         from information_schema.columns where table_schema = 'public' and table_name = $1`,
      [view],
    );
    expect(row?.columns).toBe(columns);
  });

  it("toute fonction SECURITY DEFINER du projet fixe son search_path", async () => {
    const rows = await sql<{ name: string }>(
      `select n.nspname || '.' || p.proname as name
         from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname in ('public', 'private')
          and p.prosecdef
          and not exists (
            select 1 from unnest(coalesce(p.proconfig, '{}')) as setting
             where setting like 'search_path=%')
        order by 1`,
    );
    expect(rows).toEqual([]);
  });

  it.each(["has_role", "is_staff"])("%s est SECURITY DEFINER et STABLE", async (name) => {
    const rows = await sql(
      `select p.prosecdef as definer, p.provolatile as volatility
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'private' and p.proname = $1`,
      [name],
    );
    expect(rows).toEqual([{ definer: true, volatility: "s" }]);
  });
});

describe("schéma", () => {
  it.each(["postgis", "pgcrypto"])("l'extension %s est active", async (name) => {
    expect(await sql("select 1 from pg_extension where extname = $1", [name])).toHaveLength(1);
  });

  it.each([
    ["plantations", "(user_id"],
    ["plantations", "(status)"],
    ["plantations", "(status, declared_at DESC"],
    ["plantations", "(planted_on"],
    ["plantations", "(declared_at"],
    ["plantations", "(country_code"],
    ["plantations", "(continent_code"],
    ["plantations", "(tree_type_id"],
    ["plantations", "USING gist (public_location)"],
    ["rate_limits", "(key)"],
  ])("%s a un index %s", async (table, fragment) => {
    const rows = await sql<{ indexdef: string }>(
      "select indexdef from pg_indexes where schemaname = 'public' and tablename = $1",
      [table],
    );
    expect(rows.some((row) => row.indexdef.includes(fragment))).toBe(true);
  });
});
