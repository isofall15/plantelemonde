import { randomUUID } from "node:crypto";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import pg from "pg";
import { expect, inject } from "vitest";

import type { Database } from "@/types/supabase";

export type Client = SupabaseClient<Database>;
export type AppRole = Database["public"]["Enums"]["app_role"];
export type PlantationStatus = Database["public"]["Enums"]["plantation_status"];

const config = inject("supabase");
const options = { auth: { persistSession: false, autoRefreshToken: false } };

export const apiUrl = config.apiUrl;

/** Client du serveur : clé Service Role, hors RLS. Pour préparer et vérifier les données. */
export const service: Client = createClient<Database>(config.apiUrl, config.serviceRoleKey, options);

export function anonClient(): Client {
  return createClient<Database>(config.apiUrl, config.anonKey, options);
}

/**
 * Supabase Auth avec la clé Service Role, la seule que le captcha (supabase/config.toml) dispense
 * de jeton. Un client neuf à chaque appel : une connexion remplace la clé par le jeton de la personne.
 */
export function trustedAuth(): Client["auth"] {
  return createClient<Database>(config.apiUrl, config.serviceRoleKey, options).auth;
}

export const pool = new pg.Pool({ connectionString: config.dbUrl, max: 12 });

/** Requête SQL en propriétaire de la base, pour préparer un état ou le vérifier. */
export async function sql<Row extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  values: unknown[] = [],
): Promise<Row[]> {
  const result = await pool.query<Row>(text, values);
  return result.rows;
}

export const PASSWORD = "Arbre2026test";

export type Actor = {
  id: string;
  email: string;
  client: Client;
};

const createdUsers = new Set<string>();

export async function createUser(metadata: Record<string, unknown> = {}) {
  const email = `test-${randomUUID()}@plantelemonde.test`;
  const { data, error } = await service.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: metadata,
  });
  if (error) throw new Error(`Création du compte de test impossible : ${error.message}`);
  createdUsers.add(data.user.id);
  return { id: data.user.id, email };
}

/** Crée un compte, lui donne ses rôles, puis ouvre une vraie session : le client porte son JWT. */
export async function createActor(roles: AppRole[] = []): Promise<Actor> {
  const { id, email } = await createUser({ first_name: "Awa", last_name: "Diatta" });
  for (const role of roles) {
    await sql("insert into public.user_roles (user_id, role) values ($1, $2)", [id, role]);
  }
  const { data, error } = await trustedAuth().signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`Connexion du compte de test impossible : ${error.message}`);
  const client = anonClient();
  const opened = await client.auth.setSession(data.session);
  if (opened.error) throw new Error(`Session du compte de test impossible : ${opened.error.message}`);
  return { id, email, client };
}

export function trackUser(id: string) {
  createdUsers.add(id);
}

/** Supprime les comptes créés par le fichier de test en cours, avec leurs plantations. */
export async function cleanup() {
  const ids = [...createdUsers];
  if (ids.length > 0) {
    await sql("delete from public.plantations where user_id = any($1::uuid[])", [ids]);
    await sql("delete from auth.users where id = any($1::uuid[])", [ids]);
  }
  createdUsers.clear();
}

export async function closePool() {
  await pool.end();
}

export async function treeTypeId(slug: string): Promise<number> {
  const rows = await sql<{ id: number }>("select id from public.tree_types where slug = $1", [slug]);
  const id = rows[0]?.id;
  if (id === undefined) throw new Error(`Type d'arbre absent du seed : ${slug}`);
  return id;
}

export function daysFromToday(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

type PlantationFixture = {
  status?: PlantationStatus;
  country?: string;
  tree?: string;
  plantedOn?: string;
  message?: string | null;
  latitude?: number;
  longitude?: number;
  city?: string | null;
  /** Libellé libre, pour une plantation de type « Autre ». */
  other?: string | null;
  /** Avec une photo principale publiable. */
  photo?: boolean;
};

/** Plantation posée directement en base, dans l'état voulu. */
export async function insertPlantation(userId: string, fixture: PlantationFixture = {}) {
  const rows = await sql<{ id: string }>(
    `insert into public.plantations
       (client_id, user_id, tree_type_id, country_code, latitude, longitude,
        location_source, planted_on, message, status, city, other_tree_label)
     values ($1, $2, $3, $4, $5, $6, 'gps', $7, $8, $9, $10, $11)
     returning id`,
    [
      randomUUID(),
      userId,
      await treeTypeId(fixture.tree ?? (fixture.other ? "other" : "mango")),
      fixture.country ?? "SN",
      fixture.latitude ?? 12.923456,
      fixture.longitude ?? -16.743219,
      fixture.plantedOn ?? daysFromToday(-1),
      fixture.message ?? null,
      fixture.status ?? "pending",
      fixture.city ?? null,
      fixture.other ?? null,
    ],
  );
  const id = rows[0]!.id;
  if (fixture.photo) await insertPhoto(userId, id);
  return id;
}

/** Une photo principale, avec ses deux variantes, pour cette plantation. Rend l'identifiant de la photo. */
export async function insertPhoto(userId: string, plantationId: string, color = "#2e9e65"): Promise<string> {
  const base = `${userId}/${plantationId}/${randomUUID()}`;
  const rows = await sql<{ id: string }>(
    `insert into public.plantation_photos
       (plantation_id, storage_path, thumbnail_path, medium_path, dominant_color, width, height, size_bytes)
     values ($1, $2, $3, $2, $4, 960, 720, 40000)
     returning id`,
    [plantationId, `${base}-960.webp`, `${base}-480.webp`, color],
  );
  const id = rows[0]!.id;
  await sql("update public.plantations set primary_photo_id = $2 where id = $1", [plantationId, id]);
  return id;
}

/** Valeurs qu'un utilisateur envoie pour déclarer un arbre. */
export async function declaration(userId: string) {
  return {
    client_id: randomUUID(),
    user_id: userId,
    tree_type_id: await treeTypeId("mango"),
    country_code: "SN",
    latitude: 12.923456,
    longitude: -16.743219,
    location_source: "gps" as const,
    planted_on: daysFromToday(-1),
  };
}

export function expectPermissionDenied(error: { code?: string } | null) {
  expect(error?.code).toBe("42501");
}

/** Une décision de modération telle que le serveur l'écrit, au nom de la personne qui la prend. */
export async function moderate(by: Actor, id: string, status: PlantationStatus, note?: string, correction = false) {
  const [row] = await sql<{ seen: string }>("select updated_at::text as seen from public.plantations where id = $1", [id]);
  return service.rpc("moderate_plantation", {
    p_id: id,
    p_actor_id: by.id,
    p_status: status,
    p_seen_at: row?.seen ?? new Date().toISOString(),
    ...(note ? { p_note: note } : {}),
    p_correction: correction,
  });
}
