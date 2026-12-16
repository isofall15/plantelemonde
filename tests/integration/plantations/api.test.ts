/**
 * Les routes des plantations de bout en bout : de vraies sessions, le vrai stockage, la vraie base,
 * de vraies photos. Seuls `cookies()` et `revalidateTag` de Next.js sont remplacés.
 */
import { randomUUID } from "node:crypto";

import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";

import { POST as moderateRoute } from "@/app/api/plantations/[id]/moderation/route";
import { POST as resubmitRoute } from "@/app/api/plantations/[id]/resubmit/route";
import { DELETE as deleteRoute, GET as getRoute, PATCH as patchRoute } from "@/app/api/plantations/[id]/route";
import { GET as listRoute, POST as createRoute } from "@/app/api/plantations/route";
import { GET as countriesRoute } from "@/app/api/references/countries/route";
import { POST as countryAtRoute } from "@/app/api/references/country-at/route";
import { GET as treeTypesRoute } from "@/app/api/references/tree-types/route";
import { moderatePlantation } from "@/services/plantations/moderation";

import {
  anonClient,
  cleanup,
  closePool,
  createActor,
  daysFromToday,
  insertPlantation,
  service,
  sql,
  treeTypeId,
  type Actor,
  type AppRole,
} from "../db/helpers/db";
import { drift } from "../db/helpers/drift";
import { sessionOf, type Cookie } from "../db/helpers/session";

// Ce que verrait `cookies()` de Next.js pour la requête en cours.
const request = vi.hoisted(() => ({ cookies: [] as { name: string; value: string }[] }));
const revalidateTag = vi.hoisted(() => vi.fn());

vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => request.cookies,
    set: () => {},
  }),
}));
vi.mock("next/cache", () => ({ revalidateTag }));

const config = inject("supabase");
const origin = "http://localhost:3000";

type Person = Actor & { cookies: Cookie[]; ip: string };
const people: Person[] = [];

async function person(roles: AppRole[] = []): Promise<Person> {
  const actor = await createActor(roles);
  // Une adresse par personne : les limites de débit se comptent aussi par adresse.
  const octet = () => Math.floor(Math.random() * 250) + 1;
  const created = { ...actor, cookies: await sessionOf(actor), ip: `10.${octet()}.${octet()}.${octet()}` };
  people.push(created);
  return created;
}

let awa: Person;
let ousmane: Person;
let moderator: Person;
let mango: number;
let other: number;
let photo: Buffer;

const shot = (gps = { lat: "12/1 55/1 24/1", lon: "16/1 44/1 35/1", east: "W" }) =>
  sharp({ create: { width: 1200, height: 900, channels: 3, background: { r: 30, g: 130, b: 50 } } })
    .withExif({
      IFD0: { Make: "AppareilDeTest" },
      IFD3: { GPSLatitudeRef: "N", GPSLatitude: gps.lat, GPSLongitudeRef: gps.east, GPSLongitude: gps.lon },
    })
    .jpeg()
    .toBuffer();

const exact = { latitude: 12.923456, longitude: -16.743219 };

function declarationFields(changes: Record<string, unknown> = {}) {
  return {
    client_id: randomUUID(),
    tree_type_id: mango,
    country_code: "SN",
    city: "Kafountine",
    ...exact,
    location_source: "gps",
    accuracy_m: 8,
    planted_on: daysFromToday(-1),
    message: "Un manguier pour l'école",
    ...changes,
  };
}

function formOf(fields: object, file?: Uint8Array) {
  const form = new FormData();
  form.append("data", JSON.stringify(fields));
  if (file) form.append("photo", new File([new Uint8Array(file)], "arbre.jpg", { type: "image/jpeg" }));
  return form;
}

type Handler = (request: Request, context: { params: Promise<Record<string, string>> }) => Promise<Response>;
type Answer<T> = { status: number; data: T; error?: { code: string; fields?: string[] }; raw: string };

async function call<T>(
  handler: Handler,
  as: Person | null,
  method: string,
  path: string,
  options: { id?: string; body?: BodyInit; headers?: Record<string, string> } = {},
): Promise<Answer<T>> {
  request.cookies = as?.cookies ?? [];
  const response = await handler(
    new Request(`${origin}${path}`, {
      method,
      body: options.body,
      headers: {
        origin,
        host: "localhost:3000",
        "x-vercel-forwarded-for": as?.ip ?? "10.9.9.9",
        ...options.headers,
      },
    }),
    { params: Promise.resolve<Record<string, string>>(options.id === undefined ? {} : { id: options.id }) },
  );
  const raw = await response.text();
  const body = JSON.parse(raw) as { data: T; error?: { code: string; fields?: string[] } };
  return { status: response.status, data: body.data, error: body.error, raw };
}

type Declared = {
  id: string;
  client_id: string;
  status: string;
  message: string | null;
  moderation_note: string | null;
  correction_requested_at: string | null;
  updated_at: string;
  tree_type_id: number;
  other_tree_label: string | null;
  photo: { thumbnail_url: string; medium_url: string; dominant_color: string; width: number; height: number } | null;
};

const declare = (as: Person | null, changes: Record<string, unknown> = {}, file: Uint8Array | null = photo) =>
  call<Declared>(createRoute as Handler, as, "POST", "/api/plantations", {
    body: formOf(declarationFields(changes), file ?? undefined),
  });

async function declared(as: Person, changes: Record<string, unknown> = {}): Promise<Declared> {
  const answer = await declare(as, changes);
  expect(answer.status, answer.raw).toBe(201);
  return answer.data;
}

const read = (as: Person, id: string) =>
  call<Declared>(getRoute as Handler, as, "GET", `/api/plantations/${id}`, { id });

const list = (as: Person, query = "") =>
  call<{ items: Declared[]; next_cursor: string | null }>(listRoute as Handler, as, "GET", `/api/plantations${query}`);

const revise = (as: Person, id: string, changes: object, file?: Uint8Array) =>
  call<Declared>(patchRoute as Handler, as, "PATCH", `/api/plantations/${id}`, { id, body: formOf(changes, file) });

const resubmit = (as: Person, id: string) =>
  call<Declared>(resubmitRoute as Handler, as, "POST", `/api/plantations/${id}/resubmit`, { id });

const remove = (as: Person, id: string) =>
  call<null>(deleteRoute as Handler, as, "DELETE", `/api/plantations/${id}`, { id });

async function seenAt(id: string): Promise<string> {
  const { data, error } = await service.from("plantations").select("updated_at").eq("id", id).single();
  if (error) throw error;
  return data.updated_at;
}

async function decide(as: Person, id: string, decision: Record<string, unknown>) {
  return call<{ id: string; status: string }>(moderateRoute as Handler, as, "POST", `/api/plantations/${id}/moderation`, {
    id,
    body: JSON.stringify({ seen_at: decision.seen_at ?? (await seenAt(id)), ...decision }),
    headers: { "content-type": "application/json" },
  });
}

async function approved(as: Person, changes: Record<string, unknown> = {}): Promise<Declared> {
  const plantation = await declared(as, changes);
  const answer = await decide(moderator, plantation.id, { action: "approve" });
  expect(answer.status, answer.raw).toBe(200);
  return plantation;
}

async function filesOf(bucket: string, prefix: string): Promise<string[]> {
  const rows = await sql<{ name: string }>(
    "select name from storage.objects where bucket_id = $1 and starts_with(name, $2) order by name",
    [bucket, prefix],
  );
  return rows.map((row) => row.name);
}

const pendingFiles = (as: Person, id = "") => filesOf("plantation-pending", `${as.id}/${id}`);
const publicFiles = (as: Person, id = "") => filesOf("plantation-public", `${as.id}/${id}`);

async function countOf(query: string, values: unknown[]): Promise<number> {
  return Number((await sql<{ n: string }>(query, values))[0]!.n);
}

const declarationsOf = (as: Person) => countOf("select count(*) as n from public.plantations where user_id = $1", [as.id]);
const approvedTotal = () => countOf("select approved_count as n from public.stats_global", []);

const row = async (id: string) =>
  (
    await sql<{
      user_id: string;
      status: string;
      message: string | null;
      continent_code: string;
      approved_by: string | null;
      review_reasons: string[];
      primary_photo_id: string | null;
    }>("select * from public.plantations where id = $1", [id])
  )[0];

beforeAll(async () => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", origin);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", config.apiUrl);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", config.anonKey);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", config.serviceRoleKey);
  vi.stubEnv("IP_HASH_SALT", "sel-des-tests-d-integration");
  vi.stubEnv("VERCEL", "1");

  [mango, other, photo] = await Promise.all([treeTypeId("mango"), treeTypeId("other"), shot()]);
  awa = await person();
  ousmane = await person();
  moderator = await person(["moderator"]);
  await sql("select public.rebuild_stats()");
});

beforeEach(() => {
  revalidateTag.mockClear();
});

afterAll(async () => {
  for (const bucket of ["plantation-pending", "plantation-public"]) {
    for (const { id } of people) {
      const names = await filesOf(bucket, `${id}/`);
      if (names.length > 0) await service.storage.from(bucket).remove(names);
    }
  }
  vi.unstubAllEnvs();
  await cleanup();
  await sql("select public.rebuild_stats()");
  await closePool();
});

describe("déclarer un arbre", () => {
  it("crée une déclaration en attente, avec sa photo ré-encodée dans le bucket privé", async () => {
    const answer = await declare(awa);

    expect(answer.status, answer.raw).toBe(201);
    const plantation = answer.data;
    expect(Object.keys(plantation).sort()).toEqual(
      [
        "id", "client_id", "status", "tree_type_id", "other_tree_label", "country_code", "city",
        "latitude", "longitude", "location_source", "accuracy_m", "planted_on", "message",
        "moderation_note", "correction_requested_at", "declared_at", "approved_at", "updated_at", "photo",
      ].sort(),
    );
    expect(plantation).toMatchObject({ status: "pending", ...exact, photo: { width: 960, height: 720 } });
    expect(plantation.photo?.dominant_color).toMatch(/^#[0-9a-f]{6}$/);

    expect(await row(plantation.id)).toMatchObject({
      user_id: awa.id,
      status: "pending",
      continent_code: "AF",
      review_reasons: [],
    });
    const files = await pendingFiles(awa, plantation.id);
    expect(files).toHaveLength(2);
    expect(files).toEqual([
      expect.stringMatching(new RegExp(`^${awa.id}/${plantation.id}/[0-9a-f-]{36}-480\\.webp$`)),
      expect.stringMatching(new RegExp(`^${awa.id}/${plantation.id}/[0-9a-f-]{36}-960\\.webp$`)),
    ]);
    expect(await publicFiles(awa, plantation.id)).toEqual([]);
  });

  it("rend à l'auteur des adresses signées qui servent les deux variantes, sans EXIF", async () => {
    const plantation = await declared(awa);

    for (const [url, width] of [
      [plantation.photo!.thumbnail_url, 480],
      [plantation.photo!.medium_url, 960],
    ] as const) {
      const response = await fetch(url);
      expect(response.status).toBe(200);
      const file = Buffer.from(await response.arrayBuffer());
      const metadata = await sharp(file).metadata();
      expect(metadata).toMatchObject({ format: "webp", width });
      expect(metadata.exif).toBeUndefined();
      expect(file.includes("AppareilDeTest")).toBe(false);
    }
  });

  it("accepte « Autre » avec son libellé seul", async () => {
    const plantation = await declared(awa, { tree_type_id: undefined, other_tree_label: "Néré" });
    expect(plantation).toMatchObject({ tree_type_id: other, other_tree_label: "Néré" });
  });

  it.each([
    ["« Autre » sans libellé", () => ({ tree_type_id: other }), "body.other_tree_label"],
    ["type d'arbre inconnu", () => ({ tree_type_id: 32_000 }), "body.tree_type_id"],
    ["pays inconnu", () => ({ country_code: "QQ" }), "body.country_code"],
    ["latitude impossible", () => ({ latitude: 91 }), "body.latitude"],
    ["date future", () => ({ planted_on: daysFromToday(3) }), "body.planted_on"],
    ["identifiant d'envoi absent", () => ({ client_id: undefined }), "body.client_id"],
  ])("refuse : %s, sans rien enregistrer ni déposer", async (_name, changes, field) => {
    const before = [await declarationsOf(awa), (await pendingFiles(awa)).length];

    const answer = await declare(awa, changes());

    expect(answer.status, answer.raw).toBe(400);
    expect(answer.error).toMatchObject({ code: "VALIDATION_FAILED", fields: [field] });
    expect([await declarationsOf(awa), (await pendingFiles(awa)).length]).toEqual(before);
  });

  it.each([
    ["un texte nommé arbre.jpg", () => Buffer.from("ceci n'est pas une photo"), 415, "UNSUPPORTED_MEDIA_TYPE"],
    ["une photo suivie d'un script", () => Buffer.concat([photo, Buffer.from("<?php echo 1; ?>")]), 400, "VALIDATION_FAILED"],
    ["une photo tronquée", () => photo.subarray(0, photo.length - 40), 400, "VALIDATION_FAILED"],
    ["un fichier de plus de 2 Mo", () => Buffer.alloc(2 * 1024 * 1024 + 1, 1), 413, "PAYLOAD_TOO_LARGE"],
  ])("refuse %s", async (_name, file, status, code) => {
    const before = [await declarationsOf(awa), (await pendingFiles(awa)).length];

    const answer = await declare(awa, {}, file());

    expect(answer.status, answer.raw).toBe(status);
    expect(answer.error?.code).toBe(code);
    expect([await declarationsOf(awa), (await pendingFiles(awa)).length]).toEqual(before);
  });

  it("refuse une déclaration sans photo", async () => {
    const answer = await declare(awa, {}, null);
    expect(answer.status).toBe(400);
    expect(answer.error).toMatchObject({ code: "VALIDATION_FAILED", fields: ["photo"] });
  });

  it("refuse le user_id d'un autre, sans rien écrire chez l'un ni chez l'autre", async () => {
    const before = [await declarationsOf(awa), await declarationsOf(ousmane)];

    const answer = await declare(awa, { user_id: ousmane.id });

    expect(answer.status).toBe(400);
    expect(answer.error?.code).toBe("VALIDATION_FAILED");
    expect([await declarationsOf(awa), await declarationsOf(ousmane)]).toEqual(before);
    expect(await pendingFiles(ousmane)).toEqual([]);
  });

  it("refuse un visiteur", async () => {
    const answer = await declare(null);
    expect(answer.status).toBe(401);
  });

  it("refuse une requête partie d'un autre site", async () => {
    const answer = await call<Declared>(createRoute as Handler, awa, "POST", "/api/plantations", {
      body: formOf(declarationFields(), photo),
      headers: { origin: "https://ailleurs.example" },
    });
    expect(answer.status).toBe(403);
    expect(answer.error?.code).toBe("INVALID_ORIGIN");
  });

  it("refuse un compte suspendu, sans rien déposer", async () => {
    const suspended = await person();
    await sql("update public.profiles set status = 'suspended' where id = $1", [suspended.id]);

    const answer = await declare(suspended);

    expect(answer.status).toBe(403);
    expect(answer.error?.code).toBe("ACCOUNT_SUSPENDED");
    expect(await declarationsOf(suspended)).toBe(0);
    expect(await pendingFiles(suspended)).toEqual([]);
  });
});

describe("idempotence", () => {
  it("deux envois identiques : une seule déclaration, une seule photo, la même réponse", async () => {
    const client_id = randomUUID();
    const first = await declare(awa, { client_id });
    expect(first.status, first.raw).toBe(201);
    const files = await pendingFiles(awa, first.data.id);
    const before = [await declarationsOf(awa), (await pendingFiles(awa)).length];

    const second = await declare(awa, { client_id });

    expect(second.status, second.raw).toBe(200);
    expect(second.data.id).toBe(first.data.id);
    expect([await declarationsOf(awa), (await pendingFiles(awa)).length]).toEqual(before);
    expect(await pendingFiles(awa, first.data.id)).toEqual(files);
    expect(await countOf("select count(*) as n from public.plantation_photos where plantation_id = $1", [first.data.id])).toBe(1);
  });

  it("une nouvelle tentative rend la déclaration enregistrée, même si son contenu a changé", async () => {
    const client_id = randomUUID();
    const first = await declared(awa, { client_id, message: "premier texte" });

    const second = await declare(awa, { client_id, message: "autre texte" });

    expect(second.status).toBe(200);
    expect(second.data).toMatchObject({ id: first.id, message: "premier texte" });
  });

  it("quatre envois simultanés : une seule déclaration, une seule photo, aucun fichier en trop", async () => {
    const client_id = randomUUID();
    const before = (await pendingFiles(awa)).length;

    const answers = await Promise.all(Array.from({ length: 4 }, () => declare(awa, { client_id })));

    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 200, 200, 201]);
    expect(new Set(answers.map((answer) => answer.data.id)).size).toBe(1);
    expect(await countOf("select count(*) as n from public.plantations where client_id = $1", [client_id])).toBe(1);
    expect((await pendingFiles(awa)).length).toBe(before + 2);
  });

  it("le même client_id chez deux personnes donne deux déclarations", async () => {
    const client_id = randomUUID();
    const mine = await declared(awa, { client_id });
    const theirs = await declared(ousmane, { client_id });
    expect(theirs.id).not.toBe(mine.id);
  });
});

describe("déclarations à vérifier", () => {
  it("un point en Gambie déclaré au Sénégal est accepté, et signalé", async () => {
    const plantation = await declared(awa, { latitude: 13.4549, longitude: -16.5775 });
    expect((await row(plantation.id))?.review_reasons).toContain("country_mismatch");
  });

  it("un point en plein océan est accepté, et signalé", async () => {
    const plantation = await declared(awa, { latitude: 20, longitude: -35 });
    expect((await row(plantation.id))?.review_reasons).toContain("country_unknown");
  });

  it("une photo prise à Paris pour un arbre déclaré à Kafountine est signalée", async () => {
    const paris = await shot({ lat: "48/1 51/1 24/1", lon: "2/1 21/1 3/1", east: "E" });
    const answer = await declare(awa, {}, paris);

    expect(answer.status, answer.raw).toBe(201);
    expect((await row(answer.data.id))?.review_reasons).toEqual(["photo_location_mismatch"]);
  });

  describe("photo compressée par le navigateur, donc sans EXIF", () => {
    // Une personne à part : `awa` approche de sa limite de déclarations du jour.
    let khady: Person;
    beforeAll(async () => {
      khady = await person();
    });

    const compressed = () =>
      sharp({ create: { width: 1280, height: 960, channels: 3, background: { r: 30, g: 130, b: 50 } } })
        .webp()
        .toBuffer();

    it("sa position d'origine, annoncée loin du point déclaré, est signalée", async () => {
      const answer = await declare(khady, { photo_location: { latitude: 48.8566, longitude: 2.3508 } }, await compressed());

      expect(answer.status, answer.raw).toBe(201);
      expect((await row(answer.data.id))?.review_reasons).toEqual(["photo_location_mismatch"]);
    });

    it("annoncée près du point déclaré : rien à signaler, et l'API ne la rend pas", async () => {
      const answer = await declare(khady, { photo_location: exact }, await compressed());

      expect(answer.status, answer.raw).toBe(201);
      expect((await row(answer.data.id))?.review_reasons).toEqual([]);
      expect(answer.raw).not.toContain("photo_location");
    });

    it("une position impossible est refusée", async () => {
      const answer = await declare(khady, { photo_location: { latitude: 120, longitude: 0 } }, await compressed());

      expect(answer.status).toBe(400);
    });
  });

  it("les signalements ne sont pas dans ce que l'API rend à l'auteur", async () => {
    const answer = await declare(awa, { latitude: 13.4549, longitude: -16.5775 });
    expect(answer.raw).not.toContain("country_mismatch");
    expect(answer.raw).not.toContain("review_reasons");
  });
});

describe("listes du formulaire", () => {
  const get = (handler: unknown, path: string) =>
    (handler as Handler)(new Request(`${origin}${path}`, { headers: { "x-vercel-forwarded-for": "10.7.7.7" } }), {
      params: Promise.resolve({}),
    });

  it("les types d'arbres se lisent sans compte, « Autre » en dernier, et se gardent une heure", async () => {
    const response = await get(treeTypesRoute, "/api/references/tree-types?locale=fr");

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("public, max-age=3600");
    const { data } = (await response.json()) as { data: { id: number; name: string; other?: true }[] };
    expect(data).toContainEqual({ id: mango, name: "Manguier" });
    expect(data.at(-1)).toEqual({ id: other, name: "Autre", other: true });
  });

  it("les pays viennent avec leur continent, nommés dans la langue demandée", async () => {
    const response = await get(countriesRoute, "/api/references/countries?locale=en");

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("public, max-age=3600");
    const { data } = (await response.json()) as {
      data: { countries: { code: string; continent: string; name: string }[]; continents: Record<string, string> };
    };
    expect(data.countries).toContainEqual({ code: "SN", continent: "AF", name: "Senegal" });
    expect(data.continents.AF).toBe("Africa");
  });

  it.each(["", "?locale=xx"])("sans langue connue (« %s ») : 400, non gardé en cache", async (query) => {
    const response = await get(treeTypesRoute, `/api/references/tree-types${query}`);

    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  const locate = (as: Person | null, point: object) =>
    call<{ code: string | null }>(countryAtRoute as Handler, as, "POST", "/api/references/country-at", {
      body: JSON.stringify(point),
      headers: { "content-type": "application/json" },
    });

  it.each([
    ["Kafountine", { latitude: 12.9234, longitude: -16.7432 }, "SN"],
    ["Banjul", { latitude: 13.4549, longitude: -16.5775 }, "GM"],
    ["en plein océan", { latitude: 20, longitude: -35 }, null],
  ])("le pays proposé pour %s est %s", async (_name, point, code) => {
    expect(await locate(awa, point)).toMatchObject({ status: 200, data: { code } });
  });

  it("le pays d'une position ne se demande pas sans compte", async () => {
    expect(await locate(null, exact)).toMatchObject({ status: 401, error: { code: "UNAUTHENTICATED" } });
  });

  it("une position impossible est refusée", async () => {
    expect(await locate(awa, { latitude: 200, longitude: 0 })).toMatchObject({ status: 400 });
  });
});

describe("limite par jour", () => {
  let fatou: Person;

  beforeAll(async () => {
    fatou = await person();
    await sql(
      `insert into public.plantations (client_id, user_id, tree_type_id, country_code, latitude, longitude, location_source, planted_on)
       select gen_random_uuid(), $1, $2, 'SN', 12.9, -16.7, 'gps', current_date - 1 from generate_series(1, 49)`,
      [fatou.id, mango],
    );
  });

  it("la cinquantième déclaration passe, la suivante non, et rien n'est déposé pour elle", async () => {
    const last = await declared(fatou);
    const files = await pendingFiles(fatou);

    const answer = await declare(fatou);

    expect(answer.status, answer.raw).toBe(429);
    expect(answer.error?.code).toBe("RATE_LIMITED");
    expect(await declarationsOf(fatou)).toBe(50);
    expect(await pendingFiles(fatou)).toEqual(files);

    // Un envoi déjà reçu reste rejouable : sinon le téléphone le garderait en file pour toujours.
    const replay = await declare(fatou, { client_id: last.client_id });
    expect(replay.status, replay.raw).toBe(200);
  });

  it("la base refuse aussi une déclaration écrite sans passer par l'API", async () => {
    const { error } = await fatou.client.from("plantations").insert({
      client_id: randomUUID(),
      tree_type_id: mango,
      country_code: "SN",
      ...exact,
      location_source: "gps",
      planted_on: daysFromToday(-1),
    });
    expect(error?.code).toBe("PL429");
  });

  it("les déclarations de plus de 24 heures ne comptent plus", async () => {
    await sql("update public.plantations set declared_at = now() - interval '25 hours' where user_id = $1", [fatou.id]);
    await declared(fatou);
  });
});

describe("mes déclarations", () => {
  let moussa: Person;
  let ids: string[];

  beforeAll(async () => {
    moussa = await person();
    ids = [];
    for (let index = 0; index < 23; index++) {
      ids.push(await insertPlantation(moussa.id, { status: index < 3 ? "approved" : "pending" }));
    }
    // Deux déclarations à la même microseconde : le curseur doit les départager par leur identifiant.
    await sql("update public.plantations set declared_at = (select declared_at from public.plantations where id = $1) where id = $2", [
      ids[4],
      ids[3],
    ]);
  });

  it("viennent par pages de 20, des plus récentes aux plus anciennes, sans trou ni doublon", async () => {
    const first = await list(moussa);
    expect(first.status, first.raw).toBe(200);
    expect(first.data.items).toHaveLength(20);
    expect(first.data.next_cursor).toEqual(expect.any(String));

    const second = await list(moussa, `?cursor=${encodeURIComponent(first.data.next_cursor!)}`);
    expect(second.status, second.raw).toBe(200);
    expect(second.data.items).toHaveLength(3);
    expect(second.data.next_cursor).toBeNull();

    const expected = (
      await sql<{ id: string }>("select id from public.plantations where user_id = $1 order by declared_at desc, id desc", [moussa.id])
    ).map(({ id }) => id);
    expect([...first.data.items, ...second.data.items].map(({ id }) => id)).toEqual(expected);
  });

  it("une page qui se coupe entre deux déclarations de même date ne perd ni l'une ni l'autre", async () => {
    const [tied] = await sql<{ declared_at: string; id: string }>(
      `select to_jsonb(declared_at) #>> '{}' as declared_at, id from public.plantations
        where id = any($1::uuid[]) order by id desc limit 1`,
      [[ids[3], ids[4]]],
    );
    const cursor = Buffer.from(JSON.stringify([tied!.declared_at, tied!.id])).toString("base64url");

    const page = await list(moussa, `?cursor=${cursor}`);

    expect(page.status, page.raw).toBe(200);
    const returned = page.data.items.map(({ id }) => id);
    expect(returned).not.toContain(tied!.id);
    expect(returned).toContain(tied!.id === ids[3] ? ids[4] : ids[3]);
  });

  it("se filtrent par statut", async () => {
    const answer = await list(moussa, "?status=approved");
    expect(answer.data.items.map(({ id }) => id).sort()).toEqual(ids.slice(0, 3).sort());
  });

  it.each(["pas-un-curseur", Buffer.from('["hier","x"]').toString("base64url")])("curseur fabriqué (%s) : 400", async (cursor) => {
    const answer = await list(moussa, `?cursor=${cursor}`);
    expect(answer.status).toBe(400);
    expect(answer.error).toMatchObject({ fields: ["query.cursor"] });
  });

  it("ne contiennent que les siennes", async () => {
    const answer = await list(ousmane);
    expect(answer.status).toBe(200);
    for (const { id } of answer.data.items) expect((await row(id))?.user_id).toBe(ousmane.id);
  });

  it("même pour la modération, que la RLS laisserait tout lire", async () => {
    const answer = await list(moderator);
    expect(answer.data.items).toEqual([]);
  });
});

describe("une déclaration", () => {
  it("se lit par son auteur", async () => {
    const plantation = await declared(awa);
    const answer = await read(awa, plantation.id);
    expect(answer.status).toBe(200);
    expect(answer.data).toMatchObject({ id: plantation.id, status: "pending" });
  });

  it.each([
    ["un autre utilisateur", () => ousmane],
    ["la modération", () => moderator],
  ])("n'existe pas pour %s sur cette route", async (_name, reader) => {
    const plantation = await declared(awa);
    const answer = await read(reader(), plantation.id);
    expect(answer.status).toBe(404);
    expect(answer.raw).not.toContain(String(exact.latitude));
  });

  it("un identifiant qui n'en est pas un : 400", async () => {
    expect((await read(awa, "42")).status).toBe(400);
  });

  it("sans photo, se lit avec photo: null", async () => {
    const id = await insertPlantation(awa.id);
    expect((await read(awa, id)).data.photo).toBeNull();
  });
});

describe("modifier", () => {
  it("en attente : le texte change, et l'historique garde l'ancien avec son auteur", async () => {
    const plantation = await declared(awa, { message: "avant" });

    const answer = await revise(awa, plantation.id, { message: "après" });

    expect(answer.status, answer.raw).toBe(200);
    expect(answer.data).toMatchObject({ message: "après", status: "pending" });
    expect(
      await sql("select actor_id, previous from public.plantation_history where plantation_id = $1", [plantation.id]),
    ).toEqual([{ actor_id: awa.id, previous: { message: "avant" } }]);
  });

  it("un champ absent ne change pas, un champ à null se vide", async () => {
    const plantation = await declared(awa);

    const answer = await revise(awa, plantation.id, { city: null });

    expect(answer.data).toMatchObject({ city: null, message: "Un manguier pour l'école", ...exact });
  });

  it("refusée : une nouvelle photo la remet en attente, l'ancienne reste dans l'historique", async () => {
    const plantation = await declared(awa);
    const firstPhoto = (await row(plantation.id))!.primary_photo_id;
    expect((await decide(moderator, plantation.id, { action: "reject", reason: "On ne voit pas l'arbre." })).status).toBe(200);

    const answer = await revise(awa, plantation.id, {}, photo);

    expect(answer.status, answer.raw).toBe(200);
    expect(answer.data.status).toBe("pending");
    expect((await row(plantation.id))!.primary_photo_id).not.toBe(firstPhoto);
    expect(await pendingFiles(awa, plantation.id)).toHaveLength(4);
    const [last] = await sql<{ actor_id: string; previous: Record<string, unknown> }>(
      "select actor_id, previous from public.plantation_history where plantation_id = $1 order by id desc limit 1",
      [plantation.id],
    );
    expect(last).toEqual({ actor_id: awa.id, previous: { status: "rejected", primary_photo_id: firstPhoto } });
  });

  it("correction demandée : la corriger la remet en attente", async () => {
    const plantation = await declared(awa);
    expect((await decide(moderator, plantation.id, { action: "request_correction", message: "Quelle ville ?" })).status).toBe(200);

    const answer = await revise(awa, plantation.id, { city: "Diannah" });

    expect(answer.status, answer.raw).toBe(200);
    expect(answer.data).toMatchObject({
      status: "pending",
      city: "Diannah",
      correction_requested_at: null,
      moderation_note: "Quelle ville ?",
    });
  });

  it("déplacer le point refait le contrôle du pays", async () => {
    const plantation = await declared(awa);

    expect((await revise(awa, plantation.id, { latitude: 13.4549, longitude: -16.5775 })).status).toBe(200);
    expect((await row(plantation.id))?.review_reasons).toEqual(["country_mismatch"]);

    expect((await revise(awa, plantation.id, { country_code: "GM" })).status).toBe(200);
    expect((await row(plantation.id))?.review_reasons).toEqual([]);
  });

  it("approuvée : 409, rien ne change et rien n'est déposé", async () => {
    const plantation = await approved(awa);
    const files = await pendingFiles(awa, plantation.id);

    const answer = await revise(awa, plantation.id, { message: "après coup" }, photo);

    expect(answer.status, answer.raw).toBe(409);
    expect(await row(plantation.id)).toMatchObject({ status: "approved", message: "Un manguier pour l'école" });
    expect(await pendingFiles(awa, plantation.id)).toEqual(files);
  });

  it("signalée : 409", async () => {
    const plantation = await declared(awa);
    expect((await decide(moderator, plantation.id, { action: "flag" })).status).toBe(200);
    expect((await revise(awa, plantation.id, { message: "encore" })).status).toBe(409);
  });

  it("celle d'un autre : 404, rien ne change", async () => {
    const plantation = await declared(awa);
    expect((await revise(ousmane, plantation.id, { message: "détourné" })).status).toBe(404);
    expect((await row(plantation.id))?.message).toBe("Un manguier pour l'école");
  });

  it("sans rien à changer : 400", async () => {
    const plantation = await declared(awa);
    expect((await revise(awa, plantation.id, {})).status).toBe(400);
  });

  it("une date de plantation trop ancienne pour le jour de la déclaration : 400", async () => {
    const plantation = await declared(awa);
    const answer = await revise(awa, plantation.id, { planted_on: daysFromToday(-400) });
    expect(answer.status, answer.raw).toBe(400);
  });

  it("passer à « Autre » sans libellé : 400, et la photo jointe ne reste pas", async () => {
    const plantation = await declared(awa);

    const answer = await revise(awa, plantation.id, { tree_type_id: other }, photo);

    expect(answer.status, answer.raw).toBe(400);
    expect(await pendingFiles(awa, plantation.id)).toHaveLength(2);
  });

  it("passer de « Autre » à un arbre connu efface le libellé", async () => {
    const plantation = await declared(awa, { tree_type_id: undefined, other_tree_label: "Néré" });

    const answer = await revise(awa, plantation.id, { tree_type_id: mango });

    expect(answer.status, answer.raw).toBe(200);
    expect(answer.data).toMatchObject({ tree_type_id: mango, other_tree_label: null });
  });
});

describe("soumettre à nouveau", () => {
  it("une déclaration refusée repart en modération telle quelle", async () => {
    const plantation = await declared(awa);
    expect((await decide(moderator, plantation.id, { action: "reject", reason: "Erreur de ma part." })).status).toBe(200);

    const answer = await resubmit(awa, plantation.id);

    expect(answer.status, answer.raw).toBe(200);
    expect(answer.data).toMatchObject({ id: plantation.id, status: "pending", message: plantation.message });
  });

  it("en attente : 409, elle y est déjà", async () => {
    const plantation = await declared(awa);
    expect((await resubmit(awa, plantation.id)).status).toBe(409);
  });

  it("approuvée : 409, elle reste approuvée", async () => {
    const plantation = await approved(awa);
    expect((await resubmit(awa, plantation.id)).status).toBe(409);
    expect((await row(plantation.id))?.status).toBe("approved");
  });

  it("signalée : 409", async () => {
    const plantation = await declared(awa);
    expect((await decide(moderator, plantation.id, { action: "flag" })).status).toBe(200);
    expect((await resubmit(awa, plantation.id)).status).toBe(409);
  });

  it("celle d'un autre : 404", async () => {
    const plantation = await declared(awa);
    expect((await decide(moderator, plantation.id, { action: "reject", reason: "Non." })).status).toBe(200);
    expect((await resubmit(ousmane, plantation.id)).status).toBe(404);
    expect((await row(plantation.id))?.status).toBe("rejected");
  });
});

describe("supprimer", () => {
  it("en attente : la déclaration et ses fichiers partent, et c'est au journal", async () => {
    const plantation = await declared(awa);

    const answer = await remove(awa, plantation.id);

    expect(answer.status, answer.raw).toBe(200);
    expect(await row(plantation.id)).toBeUndefined();
    expect(await pendingFiles(awa, plantation.id)).toEqual([]);
    expect(
      await countOf("select count(*) as n from public.audit_logs where action = 'plantation.delete' and entity_id = $1 and actor_id = $2", [
        plantation.id,
        awa.id,
      ]),
    ).toBe(1);
  });

  it("approuvée : 409, elle reste, avec sa photo publique", async () => {
    const plantation = await approved(awa);

    expect((await remove(awa, plantation.id)).status).toBe(409);

    expect((await row(plantation.id))?.status).toBe("approved");
    expect(await publicFiles(awa, plantation.id)).toHaveLength(2);
  });

  it("celle d'un autre : 404, elle reste", async () => {
    const plantation = await declared(awa);
    expect((await remove(ousmane, plantation.id)).status).toBe(404);
    expect(await row(plantation.id)).toBeDefined();
  });

  it("même pour la modération, sur cette route : 404", async () => {
    const plantation = await declared(awa);
    expect((await remove(moderator, plantation.id)).status).toBe(404);
    expect(await row(plantation.id)).toBeDefined();
  });
});

describe("modérer", () => {
  it.each(["approve", "flag"])("un simple utilisateur ne peut pas (%s) : 403", async (action) => {
    const plantation = await declared(awa);

    const answer = await decide(ousmane, plantation.id, { action });

    expect(answer.status, answer.raw).toBe(403);
    expect(answer.error?.code).toBe("FORBIDDEN");
    expect((await row(plantation.id))?.status).toBe("pending");
    expect(await publicFiles(awa, plantation.id)).toEqual([]);
  });

  it("pas même sa propre déclaration", async () => {
    const plantation = await declared(awa);
    expect((await decide(awa, plantation.id, { action: "approve" })).status).toBe(403);
  });

  it("le service refuse aussi, sans compter sur la route", async () => {
    const plantation = await declared(awa);
    request.cookies = ousmane.cookies;

    await expect(
      moderatePlantation(
        plantation.id,
        { action: "approve", seen_at: await seenAt(plantation.id) },
        { actor: { id: ousmane.id, email: null, status: "active", roles: ["user"] }, headers: new Headers() },
      ),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("et la RLS aussi : avec un rôle prétendu, la session ne décide de rien", async () => {
    const plantation = await declared(awa);
    request.cookies = ousmane.cookies;

    await expect(
      moderatePlantation(
        plantation.id,
        { action: "approve", seen_at: await seenAt(plantation.id) },
        { actor: { id: ousmane.id, email: null, status: "active", roles: ["admin"] }, headers: new Headers() },
      ),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await row(plantation.id))?.status).toBe("pending");
  });

  it("approbation : photo publique, compteur +1, notification, journal, cache revalidé", async () => {
    const plantation = await declared(ousmane);
    const before = await approvedTotal();

    const answer = await decide(moderator, plantation.id, { action: "approve" });

    expect(answer.status, answer.raw).toBe(200);
    expect(answer.data).toEqual({ id: plantation.id, status: "approved" });
    expect(await row(plantation.id)).toMatchObject({ status: "approved", approved_by: moderator.id });

    const files = await publicFiles(ousmane, plantation.id);
    expect(files).toEqual(await pendingFiles(ousmane, plantation.id));
    expect(files).toHaveLength(2);
    for (const path of files) {
      const response = await fetch(`${config.apiUrl}/storage/v1/object/public/plantation-public/${path}`);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("image/webp");
    }

    expect(await approvedTotal()).toBe(before + 1);
    expect(
      await sql("select type, payload from public.notifications where user_id = $1 and payload ->> 'plantation_id' = $2", [
        ousmane.id,
        plantation.id,
      ]),
    ).toEqual([{ type: "plantation.approved", payload: { plantation_id: plantation.id } }]);
    expect(
      await sql("select actor_id, entity, metadata from public.audit_logs where action = 'plantation.approve' and entity_id = $1", [
        plantation.id,
      ]),
    ).toEqual([{ actor_id: moderator.id, entity: "plantation", metadata: { from: "pending", to: "approved" } }]);
    expect(revalidateTag.mock.calls).toEqual([
      ["statistics", "max"],
      ["map", "max"],
    ]);
  });

  it.each(["admin", "superadmin"] as const)("un %s approuve aussi", async (role) => {
    const boss = await person([role]);
    const plantation = await declared(awa);
    expect((await decide(boss, plantation.id, { action: "approve" })).status).toBe(200);
  });

  it("refus : pas de photo publique, compteur inchangé, motif enregistré, planteur prévenu", async () => {
    const plantation = await declared(ousmane);
    const before = await approvedTotal();

    const answer = await decide(moderator, plantation.id, { action: "reject", reason: "Ce n'est pas un arbre." });

    expect(answer.status, answer.raw).toBe(200);
    expect(answer.data.status).toBe("rejected");
    expect(await publicFiles(ousmane, plantation.id)).toEqual([]);
    expect(await approvedTotal()).toBe(before);
    expect((await read(ousmane, plantation.id)).data.moderation_note).toBe("Ce n'est pas un arbre.");
    expect(
      await sql("select type from public.notifications where payload ->> 'plantation_id' = $1", [plantation.id]),
    ).toEqual([{ type: "plantation.rejected" }]);
    expect(
      await countOf("select count(*) as n from public.audit_logs where action = 'plantation.reject' and entity_id = $1", [plantation.id]),
    ).toBe(1);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("demande de correction : message et date enregistrés, planteur prévenu", async () => {
    const plantation = await declared(ousmane);

    const answer = await decide(moderator, plantation.id, { action: "request_correction", message: "La photo est floue." });

    expect(answer.status, answer.raw).toBe(200);
    expect((await read(ousmane, plantation.id)).data).toMatchObject({
      status: "rejected",
      moderation_note: "La photo est floue.",
      correction_requested_at: expect.any(String),
    });
    expect(
      await sql("select type from public.notifications where payload ->> 'plantation_id' = $1", [plantation.id]),
    ).toEqual([{ type: "plantation.correction_requested" }]);
  });

  it("signaler un arbre approuvé retire sa photo du public et un à son compteur, sans notifier", async () => {
    const plantation = await approved(ousmane);
    const [path] = await publicFiles(ousmane, plantation.id);
    const before = await approvedTotal();
    revalidateTag.mockClear();

    const answer = await decide(moderator, plantation.id, { action: "flag", reason: "Photo vue ailleurs." });

    expect(answer.status, answer.raw).toBe(200);
    expect(answer.data.status).toBe("flagged");
    expect(await publicFiles(ousmane, plantation.id)).toEqual([]);
    expect((await fetch(`${config.apiUrl}/storage/v1/object/public/plantation-public/${path}`)).ok).toBe(false);
    expect(await approvedTotal()).toBe(before - 1);
    expect(
      await sql("select type from public.notifications where payload ->> 'plantation_id' = $1", [plantation.id]),
    ).toEqual([{ type: "plantation.approved" }]);
    expect(revalidateTag.mock.calls).toEqual([
      ["statistics", { expire: 0 }],
      ["map", { expire: 0 }],
    ]);
  });

  it("une déclaration signalée à tort s'approuve ensuite", async () => {
    const plantation = await declared(awa);
    expect((await decide(moderator, plantation.id, { action: "flag" })).status).toBe(200);
    expect((await decide(moderator, plantation.id, { action: "approve" })).status).toBe(200);
  });

  it("modifiée depuis qu'elle a été vue : 409, rien n'est décidé ni publié", async () => {
    const plantation = await declared(awa);
    const seen_at = await seenAt(plantation.id);
    expect((await revise(awa, plantation.id, { message: "tout autre chose" })).status).toBe(200);

    const answer = await decide(moderator, plantation.id, { action: "approve", seen_at });

    expect(answer.status, answer.raw).toBe(409);
    expect((await row(plantation.id))?.status).toBe("pending");
    expect(await publicFiles(awa, plantation.id)).toEqual([]);
    expect(
      await countOf("select count(*) as n from public.audit_logs where action = 'plantation.approve' and entity_id = $1", [plantation.id]),
    ).toBe(0);
  });

  it("déjà approuvée : 409, sa photo reste en ligne", async () => {
    const plantation = await approved(awa);
    expect((await decide(moderator, plantation.id, { action: "approve" })).status).toBe(409);
    expect(await publicFiles(awa, plantation.id)).toHaveLength(2);
  });

  it("sans photo : 409, il n'y a rien à publier", async () => {
    const id = await insertPlantation(awa.id);
    expect((await decide(moderator, id, { action: "approve" })).status).toBe(409);
    expect((await row(id))?.status).toBe("pending");
  });

  it("inconnue : 404", async () => {
    const answer = await decide(moderator, randomUUID(), { action: "approve", seen_at: new Date().toISOString() });
    expect(answer.status).toBe(404);
  });
});

describe("rien ne fuit", () => {
  it("la vue publique ne contient jamais la position exacte", async () => {
    const plantation = await approved(awa);

    const { data, error } = await anonClient().from("public_plantations").select("*").eq("id", plantation.id);

    expect(error).toBeNull();
    expect(data).toHaveLength(1);
    const published = JSON.stringify(data);
    for (const secret of ["12.923456", "16.743219", awa.email]) expect(published).not.toContain(secret);
    for (const column of ["location\"", "accuracy_m", "moderation_note", "review_reasons", "client_id"]) {
      expect(published).not.toContain(`"${column}`);
    }
  });

  it("la photo publiée n'a plus ni GPS ni appareil", async () => {
    const plantation = await approved(awa);

    for (const path of await publicFiles(awa, plantation.id)) {
      const response = await fetch(`${config.apiUrl}/storage/v1/object/public/plantation-public/${path}`);
      const file = Buffer.from(await response.arrayBuffer());
      expect((await sharp(file).metadata()).exif).toBeUndefined();
      expect(file.includes("AppareilDeTest")).toBe(false);
    }
  });

  it("la réponse faite à la modération ne contient ni position, ni adresse e-mail, ni auteur", async () => {
    const plantation = await declared(awa);
    const answer = await decide(moderator, plantation.id, { action: "approve" });

    for (const secret of ["12.923456", "16.743219", awa.email, awa.id]) expect(answer.raw).not.toContain(secret);
  });
});

describe("compteurs", () => {
  /** Suite pseudo-aléatoire reproductible : un échec se rejoue à l'identique. */
  function random(seed: number) {
    let state = seed;
    return () => {
      state = (state * 1_664_525 + 1_013_904_223) % 2 ** 32;
      return state / 2 ** 32;
    };
  }

  it("restent égaux aux comptages réels après une suite aléatoire d'opérations par l'API", async () => {
    const planters = [await person(), await person()];
    const next = random(20_261_216);
    const pick = <T>(items: readonly T[]) => items[Math.floor(next() * items.length)]!;
    const alive: { id: string; owner: Person }[] = [];
    const seen = new Set<string>();
    await sql("select public.rebuild_stats()");

    for (let step = 1; step <= 80; step++) {
      if (alive.length < 3 || (alive.length < 12 && next() < 0.2)) {
        const owner = pick(planters);
        alive.push({ id: (await declared(owner)).id, owner });
        continue;
      }

      const target = pick(alive);
      const operation = pick(["approve", "approve", "approve", "reject", "flag", "request_correction", "update", "resubmit", "delete"]);
      let answer: Answer<unknown>;
      switch (operation) {
        case "update":
          answer = await revise(target.owner, target.id, { message: `étape ${step}` });
          break;
        case "resubmit":
          answer = await resubmit(target.owner, target.id);
          break;
        case "delete":
          answer = await remove(target.owner, target.id);
          if (answer.status === 200) alive.splice(alive.indexOf(target), 1);
          break;
        case "reject":
          answer = await decide(moderator, target.id, { action: "reject", reason: "essai" });
          break;
        case "request_correction":
          answer = await decide(moderator, target.id, { action: "request_correction", message: "essai" });
          break;
        default:
          answer = await decide(moderator, target.id, { action: operation });
      }
      // Une opération impossible dans l'état courant est refusée ; rien d'autre ne doit arriver.
      expect([200, 409], `étape ${step}, ${operation} : ${answer.raw}`).toContain(answer.status);
      seen.add(`${operation}:${answer.status}`);

      if (step % 10 === 0) expect(await drift(), `étape ${step}`).toEqual([]);
    }

    expect(await drift()).toEqual([]);
    for (const outcome of ["approve:200", "approve:409", "reject:200", "flag:200", "update:200", "delete:200"]) {
      expect(seen).toContain(outcome);
    }
  }, 240_000);
});
