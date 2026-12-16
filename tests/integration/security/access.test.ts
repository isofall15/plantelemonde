/**
 * withApi de bout en bout : de vraies sessions, le vrai Supabase Auth, les vraies tables.
 * Les routes sont factices, tout le reste est le code de l'application.
 */
import { randomUUID } from "node:crypto";

import { createServerClient } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";
import { z } from "zod";

import { createWithApi } from "@/lib/security/api-handler";
import { staffRoles, type ApiPolicy } from "@/lib/security/route-policy";
import { refreshSession } from "@/lib/supabase/proxy-session";

import { cleanup, closePool, createActor, PASSWORD, sql, trustedAuth, type Actor, type AppRole } from "../db/helpers/db";

type Cookie = { name: string; value: string };

// Ce que verrait `cookies()` de Next.js pour la requête en cours.
const request = vi.hoisted(() => ({ cookies: [] as { name: string; value: string }[] }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => request.cookies,
    set: () => {},
  }),
}));

const config = inject("supabase");
const origin = "http://localhost:3000";
const sameOrigin = { origin, host: "localhost:3000" };

// Propre à cette exécution : les compteurs de débit d'une exécution précédente ne comptent pas.
const run = randomUUID();
const generous = { max: 1000, windowSeconds: 60 };

const registry: Record<string, ApiPolicy> = {
  [`GET /api/essai/${run}/public`]: { auth: "public", rateLimit: generous },
  [`GET /api/essai/${run}/compte`]: { auth: "user", rateLimit: generous },
  [`GET /api/essai/${run}/moderateur`]: { auth: "user", roles: ["moderator"], rateLimit: generous },
  [`GET /api/essai/${run}/equipe`]: { auth: "user", roles: staffRoles, rateLimit: generous },
  [`POST /api/essai/${run}/ecriture`]: { auth: "user", rateLimit: generous },
  [`POST /api/essai/${run}/limitee`]: { auth: "public", rateLimit: { max: 3, windowSeconds: 600 } },
};
const withApi = createWithApi(registry);

let executions = 0;

function handlerFor(method: string, name: string) {
  return withApi(
    {
      route: `${method} /api/essai/${run}/${name}`,
      schema: method === "POST" ? { body: z.object({ ville: z.string().min(2) }) } : {},
      ...(name === "ecriture" ? { audit: { action: "essai.ecriture", entity: "essai" } } : {}),
    },
    async () => {
      executions += 1;
      return { data: "ok", entityId: run };
    },
  );
}

/** Ouvre une vraie session et rend ses cookies, tels que le navigateur les enverrait. */
async function sessionOf(actor: Actor): Promise<Cookie[]> {
  const jar = new Map<string, string>();
  const client = createServerClient(config.apiUrl, config.anonKey, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (list) => {
        for (const { name, value } of list) jar.set(name, value);
      },
    },
  });
  const signedIn = await trustedAuth().signInWithPassword({ email: actor.email, password: PASSWORD });
  if (signedIn.error) throw signedIn.error;
  const { error } = await client.auth.setSession(signedIn.data.session);
  if (error) throw error;
  await vi.waitFor(() => expect(jar.size).toBeGreaterThan(0));
  return [...jar].map(([name, value]) => ({ name, value }));
}

async function get(name: string, cookies: Cookie[] = []) {
  request.cookies = cookies;
  return handlerFor("GET", name)(new Request(`${origin}/api/essai/${run}/${name}`), {
    params: Promise.resolve({}),
  });
}

async function post(name: string, headers: Record<string, string>, cookies: Cookie[] = [], body: object = { ville: "Diannah" }) {
  request.cookies = cookies;
  return handlerFor("POST", name)(
    new Request(`${origin}/api/essai/${run}/${name}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({}) },
  );
}

const roles = ["user", "planter", "seller", "moderator", "admin", "superadmin"] as const;
const actors = {} as Record<AppRole, Actor>;
const sessions = {} as Record<AppRole, Cookie[]>;
let suspended: Cookie[] = [];

beforeAll(async () => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", origin);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", config.apiUrl);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", config.anonKey);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", config.serviceRoleKey);
  vi.stubEnv("IP_HASH_SALT", "sel-des-tests-d-integration");

  for (const role of roles) {
    // Tout compte reçoit « user » à l'inscription : les autres rôles s'y ajoutent.
    actors[role] = await createActor(role === "user" ? [] : [role]);
    sessions[role] = await sessionOf(actors[role]);
  }

  const banned = await createActor(["moderator", "admin"]);
  suspended = await sessionOf(banned);
  await sql("update public.profiles set status = 'suspended' where id = $1", [banned.id]);
});

beforeEach(() => {
  executions = 0;
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await sql("delete from public.rate_limits where key like $1", [`%/api/essai/${run}/%`]);
  await cleanup();
  await closePool();
});

describe("visiteur", () => {
  it.each(["compte", "moderateur", "equipe"])("reçoit 401 sur /%s, sans exécution", async (name) => {
    const response = await get(name);

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: { code: "UNAUTHENTICATED" } });
    expect(executions).toBe(0);
  });

  it("entre sur une route publique", async () => {
    expect((await get("public")).status).toBe(200);
  });

  it("reçoit 401 avec un jeton inventé", async () => {
    const value = Buffer.from(
      JSON.stringify({ access_token: "faux", refresh_token: "faux", expires_at: 9_999_999_999, token_type: "bearer" }),
    ).toString("base64url");

    const response = await get("compte", [{ name: sessions.user[0]!.name, value: `base64-${value}` }]);

    expect(response.status).toBe(401);
  });
});

describe("chaque rôle, avec son propre jeton", () => {
  it.each(roles)("%s entre sur la route d'une personne connectée", async (role) => {
    expect((await get("compte", sessions[role])).status).toBe(200);
  });

  it.each([
    ["user", 403],
    ["planter", 403],
    ["seller", 403],
    ["moderator", 200],
    ["admin", 403],
    ["superadmin", 403],
  ] as const)("%s reçoit %i sur la route réservée aux modérateurs", async (role, status) => {
    const response = await get("moderateur", sessions[role]);

    expect(response.status).toBe(status);
    expect(executions).toBe(status === 200 ? 1 : 0);
  });

  it.each([
    ["user", 403],
    ["planter", 403],
    ["seller", 403],
    ["moderator", 200],
    ["admin", 200],
    ["superadmin", 200],
  ] as const)("%s reçoit %i sur la route de l'équipe", async (role, status) => {
    expect((await get("equipe", sessions[role])).status).toBe(status);
  });

  it("un rôle retiré en base ne vaut plus, même avec le même jeton", async () => {
    const actor = await createActor(["moderator"]);
    const cookies = await sessionOf(actor);
    expect((await get("moderateur", cookies)).status).toBe(200);

    await sql("delete from public.user_roles where user_id = $1 and role = 'moderator'", [actor.id]);

    expect((await get("moderateur", cookies)).status).toBe(403);
  });
});

describe("compte suspendu", () => {
  it.each(["compte", "moderateur", "equipe"])("reçoit 403 sur /%s, malgré ses rôles et son jeton valide", async (name) => {
    const response = await get(name, suspended);

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { code: "ACCOUNT_SUSPENDED" } });
    expect(executions).toBe(0);
  });
});

describe("requêtes qui modifient des données", () => {
  it.each([
    ["une origine étrangère", { origin: "https://evil.com", host: "localhost:3000" }],
    ["aucune origine", { host: "localhost:3000" }],
    ["une origine opaque", { origin: "null", host: "localhost:3000" }],
    ["un envoi intersite", { ...sameOrigin, "sec-fetch-site": "cross-site" }],
  ] as [string, Record<string, string>][])("un POST avec %s est refusé, même connecté", async (_name, headers) => {
    const response = await post("ecriture", headers, sessions.user);

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { code: "INVALID_ORIGIN" } });
    expect(executions).toBe(0);
  });

  it("un POST du site lui-même passe", async () => {
    expect((await post("ecriture", sameOrigin, sessions.user)).status).toBe(200);
    expect(executions).toBe(1);
  });

  it("un corps invalide est refusé avant l'exécution", async () => {
    const response = await post("ecriture", sameOrigin, sessions.user, { ville: "" });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "VALIDATION_FAILED", fields: ["body.ville"] } });
    expect(executions).toBe(0);
  });

  it("l'action auditée laisse une ligne, avec son auteur et une empreinte d'adresse", async () => {
    await post("ecriture", sameOrigin, sessions.planter);

    // Le journal ne s'efface pas : on ne lit que la ligne de cet auteur, créé pour ce fichier.
    const rows = await sql<{ actor_id: string; action: string; entity: string; ip_hash: string }>(
      "select actor_id, action, entity, ip_hash from public.audit_logs where entity_id = $1 and actor_id = $2",
      [run, actors.planter.id],
    );
    expect(rows).toEqual([
      {
        actor_id: actors.planter.id,
        action: "essai.ecriture",
        entity: "essai",
        ip_hash: expect.stringMatching(/^[0-9a-f]{64}$/),
      },
    ]);
  });
});

describe("limitation de débit, comptée en base", () => {
  it("au-delà du seuil, répond 429 avec Retry-After et n'exécute plus", async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      expect((await post("limitee", sameOrigin)).status).toBe(200);
    }

    const response = await post("limitee", sameOrigin);

    expect(response.status).toBe(429);
    expect(Number(response.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await response.json()).toMatchObject({ error: { code: "RATE_LIMITED" } });
    expect(executions).toBe(3);
  });
});

describe("renouvellement de la session par le proxy", () => {
  const requestWith = (cookies: Cookie[]) =>
    new NextRequest(`${origin}/fr/dashboard`, {
      headers: { cookie: cookies.map(({ name, value }) => `${name}=${value}`).join("; ") },
    });

  function expired(cookies: Cookie[]): Cookie[] {
    const [cookie] = cookies;
    const session = JSON.parse(Buffer.from(cookie!.value.replace(/^base64-/, ""), "base64url").toString()) as object;
    const value = Buffer.from(JSON.stringify({ ...session, expires_at: 1 })).toString("base64url");
    return [{ name: cookie!.name, value: `base64-${value}` }];
  }

  it("sans cookie de session, la personne est anonyme et rien n'est posé", async () => {
    const session = await refreshSession(requestWith([{ name: "NEXT_LOCALE", value: "fr" }]));
    const response = NextResponse.next();
    session.apply(response);

    expect(session.state).toBe("anonymous");
    expect(response.cookies.getAll()).toEqual([]);
  });

  it("une session valide est reconnue", async () => {
    expect((await refreshSession(requestWith(sessions.seller))).state).toBe("authenticated");
  });

  it("une session expirée est renouvelée, dans la requête et dans la réponse, en HttpOnly et SameSite=Lax", async () => {
    const actor = await createActor();
    const old = expired(await sessionOf(actor));
    const incoming = requestWith(old);

    const session = await refreshSession(incoming);
    const response = NextResponse.next();
    session.apply(response);

    expect(session.state).toBe("authenticated");
    const renewed = response.cookies.get(old[0]!.name);
    expect(renewed?.value).toBeTruthy();
    expect(renewed?.value).not.toBe(old[0]!.value);
    expect(renewed).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
    expect(incoming.cookies.get(old[0]!.name)?.value).toBe(renewed?.value);
    // Une réponse qui pose une session ne doit pas entrer dans un cache partagé.
    expect(response.headers.get("cache-control")).toContain("no-store");
  });
});
