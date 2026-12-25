/**
 * Test d'intrusion de base, contre le serveur construit : ce qu'un attaquant peut essayer avec un
 * navigateur ou un terminal. Les routes viennent du registre (route-policy.ts) : une route ajoutée
 * est essayée sans que ce fichier change.
 *
 * Ailleurs, et aussi en CI : la RLS table par table (tests/integration/db), les faux fichiers envoyés
 * (tests/integration/plantations et profile), l'énumération des comptes à l'inscription, à la
 * connexion et au mot de passe oublié, et les attributs des cookies de session
 * (tests/integration/auth et security).
 */
import { randomUUID } from "node:crypto";

import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";

import { routing } from "../../src/i18n/routing";
import { apiRoutes, privateAreas } from "../../src/lib/security/route-policy";
import { localSupabase, temporaryAccount, trustedClient, useSession } from "./helpers/session";
import { discard, plantFor, type Account } from "./helpers/trees";

// Rien ici ne dépend de la taille de l'écran : essayé une fois.
test.beforeEach(({}, testInfo) => test.skip(testInfo.project.name !== "desktop", "Indépendant de la taille de l'écran."));

const FOREIGN = "https://attaquant.example";
const safe = new Set(["GET"]);

type Route = { key: string; method: string; path: string; policy: (typeof apiRoutes)[keyof typeof apiRoutes] };

const routes: Route[] = Object.entries(apiRoutes).map(([key, policy]) => {
  const [method, path] = key.split(" ") as [string, string];
  return { key, method, path: path.replace("[id]", randomUUID()), policy };
});
const privateRoutes = routes.filter((route) => route.policy.auth === "user");
// Un webhook vient d'un prestataire, sans origine ni session : il est jugé sur sa signature, à part.
const webhookRoutes = routes.filter((route) => route.policy.auth === "webhook");
const writingRoutes = routes.filter((route) => !safe.has(route.method) && route.policy.auth !== "webhook");

/** Les pages privées, sous leur adresse de chaque langue. */
const privatePaths = Object.entries(routing.pathnames)
  .filter(([internal]) => Object.keys(privateAreas).some((area) => internal === area || internal.startsWith(`${area}/`)))
  .flatMap(([internal, localized]) =>
    routing.locales.map((locale) => {
      // Sans adresse déclarée pour une langue, next-intl garde le nom du dossier.
      const path = typeof localized === "string" ? localized : ((localized as Record<string, string>)[locale] ?? internal);
      return { internal, path: `/${locale}${path.replace("[id]", randomUUID())}` };
    }),
  );

const codeOf = async (response: { json: () => Promise<unknown> }) => ((await response.json()) as { error?: { code?: string } }).error?.code;

test.describe("sans compte", () => {
  test("le registre contient de quoi essayer", () => {
    expect(privateRoutes.length).toBeGreaterThan(8);
    expect(privatePaths.length).toBeGreaterThan(15);
  });

  test("chaque route privée de l'API répond 401, sans rien exécuter", async ({ request, baseURL }) => {
    for (const { key, method, path } of privateRoutes) {
      const response = await request.fetch(path, { method, headers: { origin: baseURL! } });

      expect(response.status(), key).toBe(401);
      expect(await codeOf(response), key).toBe("UNAUTHENTICATED");
    }
  });

  test("chaque page privée renvoie à la connexion, sans rien montrer", async ({ request }) => {
    for (const { path } of privatePaths) {
      const response = await request.get(path, { maxRedirects: 0 });

      expect(response.status(), path).toBe(307);
      expect(response.headers().location, path).toMatch(/\/(en\/login|(fr|es|pt|ar)\/connexion)\?next=/);
    }
  });

  // Un en-tête qui fait passer une requête pour une étape interne de Next.js ne doit pas sauter le
  // proxy (CVE-2025-29927), et de toute façon chaque page revérifie elle-même.
  test("un en-tête interne imité ne fait pas sauter la garde", async ({ request }) => {
    for (const path of ["/fr/admin", "/fr/dashboard"]) {
      const response = await request.get(path, {
        maxRedirects: 0,
        headers: { "x-middleware-subrequest": "proxy:proxy:proxy:proxy:proxy" },
      });
      expect(response.status(), path).not.toBe(200);
    }
  });
});

test.describe("requêtes venues d'un autre site", () => {
  useSession("user");

  test("aucune route qui écrit n'accepte une autre origine, ni son absence", async ({ page }) => {
    for (const { key, method, path } of writingRoutes) {
      for (const headers of [{ origin: FOREIGN }, { origin: "null" }, {} as Record<string, string>]) {
        const response = await page.request.fetch(path, { method, headers });

        expect(response.status(), `${key} ${JSON.stringify(headers)}`).toBe(403);
        expect(await codeOf(response), key).toBe("INVALID_ORIGIN");
      }
    }
  });

  test("un webhook sans signature est refusé, d'où qu'il vienne et même avec une session", async ({ page, baseURL }) => {
    expect(webhookRoutes.length).toBeGreaterThan(0);
    for (const { key, method, path } of webhookRoutes) {
      for (const headers of [{ origin: FOREIGN }, { origin: baseURL! }, {} as Record<string, string>]) {
        const response = await page.request.fetch(path, { method, headers, data: { event: "transaction.success", data: {} } });

        expect(response.status(), `${key} ${JSON.stringify(headers)}`).toBe(401);
        expect(await codeOf(response), key).toBe("UNAUTHENTICATED");
      }
    }
  });

  test("aucune réponse n'autorise un autre site à la lire", async ({ request }) => {
    for (const path of ["/api/auth/session", "/api/gallery", "/api/plantations"]) {
      for (const method of ["GET", "OPTIONS"]) {
        const response = await request.fetch(path, { method, headers: { origin: FOREIGN } });
        expect(response.headers()["access-control-allow-origin"], `${method} ${path}`).toBeUndefined();
      }
    }
  });
});

test.describe("redirection ouverte", () => {
  useSession("user");

  const destinations = [
    "https://attaquant.example",
    "//attaquant.example",
    "/\\attaquant.example",
    "/%2F%2Fattaquant.example",
    "/%5Cattaquant.example",
    "/..//attaquant.example",
    "javascript:alert(1)",
    "/\t/attaquant.example",
  ];

  test("le paramètre « next » ne mène jamais hors du site", async ({ page, baseURL }) => {
    for (const next of destinations) {
      const response = await page.request.get(`/fr/connexion?next=${encodeURIComponent(next)}`, { maxRedirects: 0 });
      const location = response.headers().location;

      // Déjà connectée, la personne est renvoyée : toujours chez nous.
      expect(location, next).toBeTruthy();
      expect(new URL(location!, baseURL).origin, next).toBe(new URL(baseURL!).origin);
    }
  });
});

test.describe("élévation de privilèges", () => {
  let account: Account;
  let treeId: string;

  test.beforeAll(async ({ baseURL }, testInfo) => {
    if (testInfo.project.name !== "desktop" || !localSupabase()) return;
    account = await temporaryAccount(baseURL!);
    treeId = await plantFor(account.id, { status: "pending" });
  });

  test.afterAll(async () => {
    if (account) await discard(account);
  });

  test.beforeEach(async ({ context }) => {
    test.skip(!localSupabase(), "Supabase local requis : npm run db:start");
    await context.addCookies(account.cookies);
  });

  /** Un jeton de cette personne, pour parler à la base sans passer par le site. */
  async function directClient() {
    const supabase = localSupabase()!;
    const client = createClient(supabase.url, supabase.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const signedIn = await trustedClient().auth.signInWithPassword({ email: account.email, password: account.password });
    await client.auth.setSession(signedIn.data.session!);
    return client;
  }

  test("un compte ordinaire n'entre ni dans les routes ni dans les pages de l'équipe", async ({ page, baseURL }) => {
    const restricted = privateRoutes.filter(({ policy }) => "roles" in policy);
    expect(restricted.length).toBeGreaterThan(0);
    for (const { key, method, path } of restricted) {
      const response = await page.request.fetch(path, { method, headers: { origin: baseURL! } });
      expect(response.status(), key).toBe(403);
    }

    for (const { path } of privatePaths.filter(({ internal }) => internal.startsWith("/admin"))) {
      expect((await page.request.get(path, { maxRedirects: 0 })).status(), path).toBe(404);
    }
  });

  test("l'API refuse de changer le statut, l'auteur ou le rôle d'un arbre", async ({ page, baseURL }) => {
    for (const extra of [{ status: "approved" }, { user_id: randomUUID() }, { role: "admin" }, { review_reasons: [] }]) {
      const response = await page.request.patch(`/api/plantations/${treeId}`, {
        headers: { origin: baseURL! },
        multipart: { data: JSON.stringify({ message: "essai", ...extra }) },
      });
      expect(response.status(), JSON.stringify(extra)).toBe(400);
    }

    const { data } = await trustedClient().from("plantations").select("status, user_id, message").eq("id", treeId).single();
    expect(data).toEqual({ status: "pending", user_id: account.id, message: expect.not.stringMatching(/^essai$/) });
  });

  test("la base elle-même refuse ces changements à qui lui parle directement", async () => {
    const client = await directClient();

    await client.from("user_roles").insert({ user_id: account.id, role: "superadmin", assigned_by: account.id });
    await client.from("profiles").update({ status: "active", approved_trees_count: 999 } as never).eq("id", account.id);
    await client.from("plantations").update({ status: "approved" }).eq("id", treeId);
    await client.from("plantations").update({ user_id: randomUUID() }).eq("id", treeId);

    const trusted = trustedClient();
    const roles = await trusted.from("user_roles").select("role").eq("user_id", account.id);
    expect(roles.data).toEqual([{ role: "user" }]);
    const profile = await trusted.from("profiles").select("approved_trees_count").eq("id", account.id).single();
    expect(profile.data).toEqual({ approved_trees_count: 0 });
    const tree = await trusted.from("plantations").select("status, user_id").eq("id", treeId).single();
    expect(tree.data).toEqual({ status: "pending", user_id: account.id });
  });

  test("les tables internes ne se lisent pas, même connecté", async () => {
    const client = await directClient();

    for (const table of ["audit_logs", "rate_limits"] as const) {
      const { data, error } = await client.from(table as never).select("*").limit(1);
      expect(error !== null || (data ?? []).length === 0, table).toBe(true);
    }
    const others = await client.from("profiles").select("id").neq("id", account.id).limit(1);
    expect(others.data ?? []).toEqual([]);
  });
});

test.describe("injections", () => {
  const payloads = ["'; drop table public.plantations; --", "1' or '1'='1", "%27%20or%201=1--", "<script>alert(1)</script>", "\"><img src=x onerror=alert(1)>"];

  test("une recherche piégée ne casse rien et ne revient pas en code dans la page", async ({ request }) => {
    for (const payload of payloads) {
      const q = encodeURIComponent(payload);
      // La langue est donnée : la recherche va jusqu'à la base, au lieu d'être refusée avant.
      for (const path of [`/api/gallery?locale=fr&q=${q}`, `/api/gallery?locale=fr&country=${q}`, `/api/map/plantations?bbox=${q}`, `/api/map/plantations/${q}`]) {
        const response = await request.get(path);
        expect(response.status(), path).toBeLessThan(500);
        expect(await response.text(), path).not.toContain("<script>alert(1)</script>");
      }
      const page = await (await request.get(`/fr/galerie?q=${q}`)).text();
      expect(page, payload).not.toContain("<script>alert(1)</script>");
      expect(page, payload).not.toContain("<img src=x onerror");
    }
    expect((await request.get("/api/gallery?locale=fr")).status()).toBe(200);
  });

  test("une réponse d'erreur ne dit rien du serveur", async ({ request }) => {
    const responses = [
      await request.get("/api/gallery?locale=fr&cursor=%00"),
      await request.get("/api/map/plantations/pas-un-identifiant"),
      await request.post("/api/plantations", { headers: { origin: "null" } }),
    ];
    for (const response of responses) {
      expect(await response.text()).not.toMatch(/postgres|supabase|relation|syntax|stack|node_modules|at [\w.]+ \(/i);
    }
  });
});
