/**
 * Le profil et le compte, contre le vrai Supabase local : vraies sessions, vrai stockage, vraie
 * base, vraies images. Seuls les en-têtes, les cookies et `revalidateTag` de Next.js sont remplacés.
 */
import { randomUUID } from "node:crypto";

import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";

import { DELETE as deleteAvatarRoute, PUT as putAvatarRoute } from "@/app/api/profile/avatar/route";
import { logOutEverywhereAction } from "@/services/auth/actions";
import { privilegedAuth } from "@/services/auth/clients";
import { deleteAccountAction, updateProfileAction } from "@/services/profile/actions";
import { getOwnProfile } from "@/services/profile/profile";

import {
  anonClient,
  cleanup,
  closePool,
  createActor,
  expectPermissionDenied,
  insertPlantation,
  PASSWORD,
  service,
  sql,
  trustedAuth,
  type Actor,
  type AppRole,
  type PlantationStatus,
} from "../db/helpers/db";
import { sessionOf } from "../db/helpers/session";

// Ce que `headers()` et `cookies()` de Next.js rendraient pour la requête en cours.
const jar = vi.hoisted(() => new Map<string, string>());
const incoming = vi.hoisted(() => ({ ip: "10.0.0.1", origin: "http://localhost:3000" }));
const revalidateTag = vi.hoisted(() => vi.fn());

vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({ origin: incoming.origin, host: "localhost:3000", "x-vercel-forwarded-for": incoming.ip }),
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => {
      if (value) jar.set(name, value);
      else jar.delete(name);
    },
    delete: (name: string) => {
      jar.delete(name);
    },
  }),
}));
vi.mock("next/cache", () => ({ revalidateTag }));

const config = inject("supabase");
const origin = "http://localhost:3000";
const PENDING = "plantation-pending";
const PUBLIC = "plantation-public";
const AVATARS = "avatars";

const people: string[] = [];
let address = 0;

async function person(roles: AppRole[] = []): Promise<Actor> {
  const actor = await createActor(roles);
  people.push(actor.id);
  return actor;
}

/** Les appels suivants sont faits par cette personne, depuis une adresse à elle. */
async function as(actor: Actor | null): Promise<void> {
  jar.clear();
  address += 1;
  incoming.ip = `10.77.${Math.floor(address / 250)}.${(address % 250) + 1}`;
  incoming.origin = origin;
  if (!actor) return;
  for (const { name, value } of await sessionOf(actor)) jar.set(name, value);
}

async function filesOf(bucket: string, prefix: string): Promise<string[]> {
  const rows = await sql<{ name: string }>(
    "select name from storage.objects where bucket_id = $1 and starts_with(name, $2) order by name",
    [bucket, prefix],
  );
  return rows.map((row) => row.name);
}

/** Une photo de téléphone : JPEG, avec la marque de l'appareil et sa position. */
const shot = () =>
  sharp({ create: { width: 640, height: 480, channels: 3, background: { r: 30, g: 130, b: 50 } } })
    .withExif({
      IFD0: { Make: "AppareilDeTest" },
      IFD3: { GPSLatitudeRef: "N", GPSLatitude: "12/1 55/1 24/1", GPSLongitudeRef: "W", GPSLongitude: "16/1 44/1 35/1" },
    })
    .jpeg()
    .toBuffer();

type Answer = { status: number; data?: { url: string } | null; error?: { code: string } };

async function avatarCall(
  method: "PUT" | "DELETE",
  file?: Uint8Array,
  fields: object = {},
): Promise<Answer> {
  let body: FormData | undefined;
  if (method === "PUT") {
    body = new FormData();
    body.append("data", JSON.stringify(fields));
    if (file) body.append("photo", new File([new Uint8Array(file)], "moi.jpg", { type: "image/jpeg" }));
  }
  const handler = method === "PUT" ? putAvatarRoute : deleteAvatarRoute;
  const response = await (handler as (request: Request, context: object) => Promise<Response>)(
    new Request(`${origin}/api/profile/avatar`, {
      method,
      body,
      headers: { origin: incoming.origin, host: "localhost:3000", "x-vercel-forwarded-for": incoming.ip },
    }),
    { params: Promise.resolve({}) },
  );
  return { status: response.status, ...((await response.json()) as Omit<Answer, "status">) };
}

async function profileOf(id: string) {
  const rows = await sql<{
    first_name: string | null;
    last_name: string | null;
    country_code: string | null;
    city: string | null;
    bio: string | null;
    locale: string;
    avatar_path: string | null;
    status: string;
    approved_trees_count: number;
  }>("select * from public.profiles where id = $1", [id]);
  return rows[0];
}

async function countOf(query: string, values: unknown[]): Promise<number> {
  return Number((await sql<{ n: string }>(query, values))[0]!.n);
}

beforeAll(() => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", origin);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", config.apiUrl);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", config.anonKey);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", config.serviceRoleKey);
  // Propre à ce fichier : les compteurs de débit d'une exécution précédente ne comptent pas.
  vi.stubEnv("IP_HASH_SALT", `sel-${randomUUID()}`);
  vi.stubEnv("VERCEL", "1");
});

afterAll(async () => {
  for (const bucket of [PENDING, PUBLIC, AVATARS]) {
    for (const id of people) {
      const names = await filesOf(bucket, `${id}/`);
      if (names.length > 0) await service.storage.from(bucket).remove(names);
    }
  }
  await sql("delete from public.plantations where user_id is null and city is null and message is null and id = any($1::uuid[])", [
    keptPlantations,
  ]);
  for (const bucket of [PENDING, PUBLIC]) {
    for (const id of keptPlantations) {
      const names = await filesOf(bucket, `anonyme/${id}/`);
      if (names.length > 0) await service.storage.from(bucket).remove(names);
    }
  }
  vi.unstubAllEnvs();
  await cleanup();
  await sql("select public.rebuild_stats()");
  await closePool();
});

/** Arbres qui survivent à leur auteur : `cleanup` ne les retrouverait pas. */
const keptPlantations: string[] = [];

describe("photo de profil", () => {
  let awa: Actor;

  beforeAll(async () => {
    awa = await person();
  });

  it("est ré-encodée en un carré WebP de 256 px, sans rien des métadonnées du téléphone", async () => {
    await as(awa);
    const answer = await avatarCall("PUT", await shot());

    expect(answer.status).toBe(200);
    const path = (await profileOf(awa.id))!.avatar_path!;
    expect(path).toMatch(new RegExp(`^${awa.id}/[0-9a-f-]{36}\\.webp$`));
    expect(answer.data?.url).toBe(`${config.apiUrl}/storage/v1/object/public/${AVATARS}/${path}`);

    const stored = new Uint8Array(await (await fetch(answer.data!.url)).arrayBuffer());
    const metadata = await sharp(stored).metadata();
    expect(metadata).toMatchObject({ format: "webp", width: 256, height: 256 });
    expect(metadata.exif).toBeUndefined();
    expect(Buffer.from(stored).includes("AppareilDeTest")).toBe(false);
  });

  it("remplace la précédente, dont le fichier disparaît", async () => {
    await as(awa);
    const before = (await profileOf(awa.id))!.avatar_path!;

    expect((await avatarCall("PUT", await shot())).status).toBe(200);

    const after = (await profileOf(awa.id))!.avatar_path!;
    expect(after).not.toBe(before);
    expect(await filesOf(AVATARS, `${awa.id}/`)).toEqual([after]);
  });

  it.each([
    ["du texte renommé en .jpg", () => Promise.resolve(new TextEncoder().encode("<?php echo 1;")), 415],
    ["un SVG", () => Promise.resolve(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')), 415],
    ["une image coupée en deux", async () => (await shot()).subarray(0, 400), 400],
    ["un fichier vide", () => Promise.resolve(new Uint8Array()), 415],
    ["un fichier de plus de 512 Ko", () => Promise.resolve(new Uint8Array(520 * 1024).fill(1)), 413],
  ])("refuse %s", async (_label, file, status) => {
    await as(awa);
    const before = (await profileOf(awa.id))!.avatar_path;

    expect((await avatarCall("PUT", await file())).status).toBe(status);

    expect((await profileOf(awa.id))!.avatar_path).toBe(before);
    expect(await filesOf(AVATARS, `${awa.id}/`)).toEqual([before]);
  });

  it("refuse un envoi sans fichier", async () => {
    await as(awa);
    expect((await avatarCall("PUT")).status).toBe(400);
  });

  it("refuse tout champ envoyé avec l'image : on ne choisit pas à qui elle va", async () => {
    const autre = await person();
    await as(awa);

    expect((await avatarCall("PUT", await shot(), { user_id: autre.id })).status).toBe(400);
    expect((await profileOf(autre.id))!.avatar_path).toBeNull();
  });

  it("est refusée sans session", async () => {
    await as(null);
    expect((await avatarCall("PUT", await shot())).status).toBe(401);
    expect((await avatarCall("DELETE")).status).toBe(401);
  });

  it("est refusée depuis un autre site", async () => {
    await as(awa);
    incoming.origin = "https://ailleurs.example";
    expect((await avatarCall("PUT", await shot())).status).toBe(403);
    expect((await avatarCall("DELETE")).status).toBe(403);
    expect((await profileOf(awa.id))!.avatar_path).not.toBeNull();
  });

  it("est refusée à un compte suspendu", async () => {
    const suspended = await person();
    await as(suspended);
    await sql("update public.profiles set status = 'suspended' where id = $1", [suspended.id]);

    expect((await avatarCall("PUT", await shot())).status).toBe(403);
    expect(await filesOf(AVATARS, `${suspended.id}/`)).toEqual([]);
  });

  it("se retire, fichier compris", async () => {
    await as(awa);
    expect((await avatarCall("DELETE")).status).toBe(200);

    expect((await profileOf(awa.id))!.avatar_path).toBeNull();
    expect(await filesOf(AVATARS, `${awa.id}/`)).toEqual([]);
  });
});

describe("modifier son profil", () => {
  const form = {
    firstName: "  Ndèye   Fatou ",
    lastName: "N’Diaye",
    countryCode: "SN",
    city: "Kafountine",
    bio: "Je plante des manguiers.\nDepuis 2020.",
    locale: "fr",
  };

  let awa: Actor;
  let ousmane: Actor;

  beforeAll(async () => {
    [awa, ousmane] = [await person(), await person()];
  });

  it("enregistre les champs, nettoyés, et revient aux réglages", async () => {
    await as(awa);
    const result = await updateProfileAction(form);

    expect(result).toEqual({ ok: true, data: { redirectTo: "/fr/dashboard/parametres?etat=enregistre" } });
    expect(await profileOf(awa.id)).toMatchObject({
      first_name: "Ndèye Fatou",
      last_name: "N’Diaye",
      country_code: "SN",
      city: "Kafountine",
      bio: "Je plante des manguiers.\nDepuis 2020.",
      locale: "fr",
    });
  });

  it("revient dans la langue choisie, et la retient pour les visites suivantes", async () => {
    await as(awa);
    const result = await updateProfileAction({ ...form, locale: "en" });

    expect(result).toEqual({ ok: true, data: { redirectTo: "/en/dashboard/settings?etat=enregistre" } });
    expect(jar.get("NEXT_LOCALE")).toBe("en");
    expect((await profileOf(awa.id))!.locale).toBe("en");
  });

  it("vide les champs facultatifs laissés vides", async () => {
    await as(awa);
    await updateProfileAction({ ...form, countryCode: "", city: "   ", bio: "" });

    expect(await profileOf(awa.id)).toMatchObject({ country_code: null, city: null, bio: null });
  });

  it("ignore les champs qui ne se modifient pas", async () => {
    await as(awa);
    const result = await updateProfileAction({
      ...form,
      status: "suspended",
      approved_trees_count: 999,
      approvedTreesCount: 999,
      role: "admin",
      avatarPath: `${ousmane.id}/volee.webp`,
      avatar_path: `${ousmane.id}/volee.webp`,
    });

    expect(result.ok).toBe(true);
    expect(await profileOf(awa.id)).toMatchObject({ status: "active", approved_trees_count: 0, avatar_path: null });
    expect(await sql("select role from public.user_roles where user_id = $1", [awa.id])).toEqual([{ role: "user" }]);
  });

  it("ne touche qu'au profil de la personne connectée, quoi que dise le navigateur", async () => {
    const before = await profileOf(ousmane.id);
    await as(awa);

    const result = await updateProfileAction({ ...form, id: ousmane.id, userId: ousmane.id });

    expect(result.ok).toBe(true);
    expect(await profileOf(ousmane.id)).toEqual(before);
  });

  it.each([
    ["des chiffres dans le prénom", { firstName: "Awa 123" }],
    ["un nom vide", { lastName: "   " }],
    ["un pays qui n'en est pas un", { countryCode: "Sénégal" }],
    ["un code de pays inconnu", { countryCode: "ZZ" }],
    ["une ville trop longue", { city: "a".repeat(121) }],
    ["une présentation trop longue", { bio: "a".repeat(501) }],
    ["une langue non proposée", { locale: "xx" }],
  ])("refuse %s", async (_label, changes) => {
    await as(awa);
    const before = await profileOf(awa.id);

    const result = await updateProfileAction({ ...form, ...changes });

    expect(result).toMatchObject({ ok: false, error: { code: "VALIDATION_FAILED" } });
    expect(await profileOf(awa.id)).toEqual(before);
  });

  it("est refusé sans session", async () => {
    await as(null);
    expect(await updateProfileAction(form)).toMatchObject({ ok: false, error: { code: "UNAUTHENTICATED" } });
  });

  it("est refusé depuis un autre site", async () => {
    await as(awa);
    incoming.origin = "https://ailleurs.example";
    expect(await updateProfileAction(form)).toMatchObject({ ok: false, error: { code: "INVALID_ORIGIN" } });
  });

  it("chacun ne lit que son propre profil", async () => {
    await as(awa);
    await expect(getOwnProfile(ousmane.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await getOwnProfile(awa.id)).toMatchObject({ firstName: "Ndèye Fatou", avatarUrl: null });
  });
});

describe("se déconnecter de tous les appareils", () => {
  const sessionsOf = (id: string) => countOf("select count(*) as n from auth.sessions where user_id = $1", [id]);

  it("ferme toutes les sessions de la personne, et aucune autre", async () => {
    const [awa, ousmane] = [await person(), await person()];
    await trustedAuth().signInWithPassword({ email: awa.email, password: PASSWORD });
    await as(awa);
    expect(await sessionsOf(awa.id)).toBeGreaterThan(1);
    const theirs = await sessionsOf(ousmane.id);

    const result = await logOutEverywhereAction({ locale: "fr" });

    expect(result).toEqual({ ok: true, data: { redirectTo: "/fr/connexion?etat=deconnecte-partout" } });
    expect(await sessionsOf(awa.id)).toBe(0);
    expect(await sessionsOf(ousmane.id)).toBe(theirs);
    expect([...jar.keys()].filter((name) => name.startsWith("sb-"))).toEqual([]);
    expect(
      await countOf("select count(*) as n from public.audit_logs where action = 'auth.sessions.revoke' and entity_id = $1", [awa.id]),
    ).toBe(1);
  });

  it("est refusé sans session", async () => {
    await as(null);
    expect(await logOutEverywhereAction({ locale: "fr" })).toMatchObject({ ok: false, error: { code: "UNAUTHENTICATED" } });
  });
});

describe("supprimer son compte", () => {
  const remove = (password: string) => deleteAccountAction({ password, locale: "fr" });

  /** Un arbre avec sa photo : les fichiers dans le bucket privé, et dans le public s'il est approuvé. */
  async function tree(owner: Actor, status: PlantationStatus) {
    const id = await insertPlantation(owner.id, { status, message: "Pour ma fille Aminata" });
    await sql("update public.plantations set city = 'Diannah', accuracy_m = 6 where id = $1", [id]);

    const base = `${owner.id}/${id}/${randomUUID()}`;
    const paths = [`${base}-960.webp`, `${base}-480.webp`];
    const file = new Blob([`photo de ${id}`], { type: "image/webp" });
    for (const bucket of status === "approved" ? [PENDING, PUBLIC] : [PENDING]) {
      for (const path of paths) {
        const { error } = await service.storage.from(bucket).upload(path, file);
        if (error) throw error;
      }
    }

    const [photo] = await sql<{ id: string }>(
      `insert into public.plantation_photos (plantation_id, storage_path, thumbnail_path, medium_path, width, height, size_bytes)
       values ($1, $2, $3, $2, 960, 720, 1000) returning id`,
      [id, paths[0], paths[1]],
    );
    await sql("update public.plantations set primary_photo_id = $2 where id = $1", [id, photo!.id]);
    return { id, photoId: photo!.id, paths };
  }

  async function plantationRow(id: string) {
    const rows = await sql<{
      user_id: string | null;
      status: string;
      city: string | null;
      message: string | null;
      accuracy_m: number | null;
      moderation_note: string | null;
      latitude: number;
      longitude: number;
    }>(
      `select user_id, status, city, message, accuracy_m, moderation_note,
              latitude::float8 as latitude, longitude::float8 as longitude
         from public.plantations where id = $1`,
      [id],
    );
    return rows[0];
  }

  const stats = async () =>
    (await sql<{ approved: number; planters: number }>(
      "select approved_count::int as approved, planters_count::int as planters from public.stats_global",
    ))[0]!;

  describe("avec le bon mot de passe", () => {
    let awa: Actor;
    let approved: Awaited<ReturnType<typeof tree>>;
    let pending: Awaited<ReturnType<typeof tree>>;
    let rejected: Awaited<ReturnType<typeof tree>>;
    let replaced: string;
    let before: Awaited<ReturnType<typeof stats>>;
    let result: Awaited<ReturnType<typeof remove>>;
    let revalidations: unknown[][];

    beforeAll(async () => {
      awa = await person();
      approved = await tree(awa, "approved");
      pending = await tree(awa, "pending");
      rejected = await tree(awa, "rejected");
      keptPlantations.push(approved.id);

      // Une photo remplacée lors d'une correction, et une trace de l'ancienne ville.
      replaced = `${awa.id}/${approved.id}/${randomUUID()}-960.webp`;
      await service.storage.from(PENDING).upload(replaced, new Blob(["ancienne"], { type: "image/webp" }));
      await sql(
        `insert into public.plantation_photos (plantation_id, storage_path, thumbnail_path, medium_path, width, height, size_bytes)
         values ($1, $2, $2, $2, 960, 720, 1000)`,
        [approved.id, replaced],
      );
      await sql("update public.plantations set city = 'Kafountine', moderation_note = 'Merci Awa' where id = $1", [approved.id]);
      await sql("insert into public.notifications (user_id, type, payload) values ($1, 'plantation.approved', $2)", [
        awa.id,
        { plantation_id: approved.id },
      ]);
      await service.storage.from(AVATARS).upload(`${awa.id}/moi.webp`, new Blob(["moi"], { type: "image/webp" }));
      await service.storage.from("shop-logos").upload(`${awa.id}/logo.webp`, new Blob(["logo"], { type: "image/webp" }));
      await sql("select public.rebuild_stats()");
      before = await stats();

      await as(awa);
      revalidateTag.mockClear();
      result = await remove(PASSWORD);
      revalidations = [...revalidateTag.mock.calls];
    });

    it("renvoie à la page de connexion, qui le dit", () => {
      expect(result).toEqual({ ok: true, data: { redirectTo: "/fr/connexion?etat=compte-supprime" } });
    });

    it("ferme la session de ce navigateur", () => {
      expect([...jar.keys()].filter((name) => name.startsWith("sb-"))).toEqual([]);
    });

    it("supprime le compte, le profil, les rôles, les sessions et les notifications", async () => {
      for (const [table, column] of [
        ["auth.users", "id"],
        ["auth.sessions", "user_id"],
        ["public.profiles", "id"],
        ["public.user_roles", "user_id"],
        ["public.notifications", "user_id"],
      ]) {
        expect(await countOf(`select count(*) as n from ${table} where ${column} = $1`, [awa.id]), table).toBe(0);
      }
    });

    it("ne laisse plus entrer avec l'ancien mot de passe", async () => {
      const { error } = await privilegedAuth().signInWithPassword({ email: awa.email, password: PASSWORD });
      expect(error?.code).toBe("invalid_credentials");
    });

    it("supprime les arbres qui n'étaient pas approuvés, avec leurs photos", async () => {
      expect(await plantationRow(pending.id)).toBeUndefined();
      expect(await plantationRow(rejected.id)).toBeUndefined();
      expect(
        await countOf("select count(*) as n from public.plantation_photos where plantation_id = any($1)", [[pending.id, rejected.id]]),
      ).toBe(0);
    });

    it("garde l'arbre approuvé, sans auteur, sans message, sans ville, sans note", async () => {
      expect(await plantationRow(approved.id)).toMatchObject({
        user_id: null,
        status: "approved",
        city: null,
        message: null,
        accuracy_m: null,
        moderation_note: null,
      });
    });

    it("ne garde de sa position que le point arrondi", async () => {
      const row = (await plantationRow(approved.id))!;
      expect(row.latitude).toBeCloseTo(12.92, 6);
      expect(row.longitude).toBeCloseTo(-16.74, 6);
    });

    it("efface l'historique de l'arbre, qui gardait la ville, le message et la position exacte", async () => {
      expect(await countOf("select count(*) as n from public.plantation_history where plantation_id = $1", [approved.id])).toBe(0);
    });

    it("renomme la photo publiée : son adresse ne dit plus de qui elle est", async () => {
      const [photo, ...others] = await sql<{ id: string; storage_path: string; thumbnail_path: string; medium_path: string }>(
        "select id, storage_path, thumbnail_path, medium_path from public.plantation_photos where plantation_id = $1",
        [approved.id],
      );
      expect(others).toEqual([]);
      expect(photo!.id).toBe(approved.photoId);
      expect(photo!.medium_path).toBe(photo!.storage_path);

      const paths = [photo!.storage_path, photo!.thumbnail_path].sort();
      for (const path of paths) {
        expect(path).toMatch(new RegExp(`^anonyme/${approved.id}/`));
        expect(path).not.toContain(awa.id);
      }
      expect(await filesOf(PUBLIC, `anonyme/${approved.id}/`)).toEqual(paths);
      expect(await filesOf(PENDING, `anonyme/${approved.id}/`)).toEqual(paths);

      const response = await fetch(`${config.apiUrl}/storage/v1/object/public/${PUBLIC}/${photo!.thumbnail_path}`);
      expect(await response.text()).toBe(`photo de ${approved.id}`);
    });

    it("efface tous les fichiers rangés sous son identifiant, photo de profil et logos compris", async () => {
      for (const bucket of [PENDING, PUBLIC, AVATARS, "shop-logos"]) {
        expect(await filesOf(bucket, `${awa.id}/`), bucket).toEqual([]);
      }
    });

    it("l'arbre reste sur la carte, sans nom de planteur", async () => {
      const { data, error } = await anonClient()
        .from("public_plantations")
        .select("planter_id, planter_first_name, city, message")
        .eq("id", approved.id);
      expect(error).toBeNull();
      expect(data).toEqual([{ planter_id: null, planter_first_name: null, city: null, message: null }]);
    });

    it("l'arbre reste compté, le planteur ne l'est plus", async () => {
      expect(await stats()).toEqual({ approved: before.approved, planters: before.planters - 1 });
    });

    it("fait rafraîchir les pages publiques sans attendre", () => {
      expect(revalidations).toEqual([
        ["statistics", { expire: 0 }],
        ["map", { expire: 0 }],
      ]);
    });

    it("laisse une ligne au journal d'audit, sans adresse e-mail", async () => {
      const rows = await sql<{ row: string }>(
        "select to_jsonb(a)::text as row from public.audit_logs a where a.action = 'account.delete' and a.entity_id = $1",
        [awa.id],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]!.row).not.toContain(awa.email);
    });
  });

  describe("sans le bon mot de passe", () => {
    it.each([
      ["un mot de passe faux", "Baobab2026faux", "INVALID_CREDENTIALS"],
      ["aucun mot de passe", "", "VALIDATION_FAILED"],
    ])("%s ne supprime rien", async (_label, password, code) => {
      const awa = await person();
      const pending = await tree(awa, "pending");
      await as(awa);

      expect(await remove(password)).toMatchObject({ ok: false, error: { code } });

      expect(await profileOf(awa.id)).toBeDefined();
      expect(await plantationRow(pending.id)).toMatchObject({ user_id: awa.id, message: "Pour ma fille Aminata" });
      expect(await filesOf(PENDING, `${awa.id}/`)).toEqual([...pending.paths].sort());
    });

    it("les essais sont comptés, même depuis des adresses différentes", async () => {
      const awa = await person();
      await as(awa);
      for (let attempt = 0; attempt < 5; attempt += 1) {
        incoming.ip = `10.88.0.${attempt + 1}`;
        expect(await remove("Baobab2026faux")).toMatchObject({ ok: false, error: { code: "INVALID_CREDENTIALS" } });
      }

      incoming.ip = "10.88.0.99";
      expect(await remove(PASSWORD)).toMatchObject({ ok: false, error: { code: "RATE_LIMITED" } });
      expect(await profileOf(awa.id)).toBeDefined();
    });

    it("est refusé sans session", async () => {
      await as(null);
      expect(await remove(PASSWORD)).toMatchObject({ ok: false, error: { code: "UNAUTHENTICATED" } });
    });

    it("est refusé depuis un autre site, même avec le bon mot de passe", async () => {
      const awa = await person();
      await as(awa);
      incoming.origin = "https://ailleurs.example";

      expect(await remove(PASSWORD)).toMatchObject({ ok: false, error: { code: "INVALID_ORIGIN" } });
      expect(await profileOf(awa.id)).toBeDefined();
    });
  });

  it("est refusé à un superadministrateur, sans qui plus personne n'administrerait le site", async () => {
    const boss = await person(["superadmin"]);
    await as(boss);

    expect(await remove(PASSWORD)).toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    expect(await profileOf(boss.id)).toBeDefined();
  });

  describe("la fonction de la base", () => {
    it.each([
      ["un visiteur", () => Promise.resolve(anonClient())],
      ["une personne connectée, même pour son propre compte", async () => (await person()).client],
    ])("n'est pas appelable par %s", async (_label, client) => {
      const target = await person();
      const { error } = await (await client()).rpc("delete_account", { p_user_id: target.id, p_photos: [] });
      expectPermissionDenied(error);
      expect(await profileOf(target.id)).toBeDefined();
    });

    it("ne fait rien du tout si un arbre a été approuvé après la copie des photos", async () => {
      const awa = await person();
      const approved = await tree(awa, "approved");
      const pending = await tree(awa, "pending");

      const { error } = await service.rpc("delete_account", { p_user_id: awa.id, p_photos: [] });

      expect(error?.code).toBe("PL409");
      expect(await profileOf(awa.id)).toBeDefined();
      expect(await plantationRow(approved.id)).toMatchObject({ user_id: awa.id, city: "Diannah" });
      expect(await plantationRow(pending.id)).toMatchObject({ user_id: awa.id });
    });

    it("répond « introuvable » pour un compte qui n'existe pas", async () => {
      const { error } = await service.rpc("delete_account", { p_user_id: randomUUID(), p_photos: [] });
      expect(error?.code).toBe("PL404");
    });
  });
});
