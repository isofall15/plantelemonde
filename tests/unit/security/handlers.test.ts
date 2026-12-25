// @vitest-environment node
// withApi et withAction : ordre des contrôles, réponses, masquage des erreurs.
import { redirect } from "next/navigation";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import type { AuditAction } from "@/constants/audit";
import { createWithAction, withAction } from "@/lib/security/action-handler";
import { createWithApi, withApi } from "@/lib/security/api-handler";
import { AppError } from "@/lib/security/errors";

const calls = vi.hoisted(() => [] as string[]);
const guards = vi.hoisted(() => ({ requireUser: vi.fn(), requireRole: vi.fn() }));
const enforceRateLimit = vi.hoisted(() => vi.fn());
const recordAudit = vi.hoisted(() => vi.fn());
const incoming = vi.hoisted(() => ({ headers: new Headers() }));

vi.mock("@/lib/auth/guards", () => guards);
vi.mock("@/lib/security/rate-limit", () => ({ enforceRateLimit }));
vi.mock("@/lib/security/audit", () => ({ recordAudit }));
vi.mock("next/headers", () => ({ headers: async () => incoming.headers }));

const awa = { id: "awa", email: null, status: "active", roles: ["user"] };
const rateLimit = { max: 5, windowSeconds: 60 };
const sameOrigin = { origin: "http://localhost:3000", host: "localhost:3000" };

beforeEach(() => {
  calls.length = 0;
  incoming.headers = new Headers(sameOrigin);
  guards.requireUser.mockImplementation(async () => {
    calls.push("auth");
    return awa;
  });
  guards.requireRole.mockImplementation(async (roles: string[]) => {
    calls.push(`role:${roles.join(",")}`);
    return awa;
  });
  enforceRateLimit.mockImplementation(async () => {
    calls.push("rate-limit");
  });
  recordAudit.mockResolvedValue(undefined);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe("withApi", () => {
  const api = createWithApi({
    "GET /api/public": { auth: "public", rateLimit },
    "GET /api/me": { auth: "user", rateLimit },
    "POST /api/trees/[id]": { auth: "user", roles: ["moderator", "admin"], rateLimit },
    "POST /api/public-form": { auth: "public", rateLimit },
    "POST /api/webhooks/paiement": { auth: "webhook", rateLimit },
    "GET /api/cron/tache": { auth: "cron", rateLimit },
  });

  const context = (params: Record<string, string> = {}) => ({ params: Promise.resolve(params) });

  function post(body: string, headers: Record<string, string> = {}, path = "/api/trees/42") {
    return new Request(`http://localhost:3000${path}`, {
      method: "POST",
      body,
      headers: { ...sameOrigin, "content-type": "application/json", ...headers },
    });
  }

  const schema = {
    body: z.object({ decision: z.enum(["approved", "rejected"]) }),
    params: z.object({ id: z.string().regex(/^\d+$/) }),
    query: z.object({ note: z.string().optional(), tag: z.array(z.string()).optional() }),
  };

  const route = api({ route: "POST /api/trees/[id]", schema }, async ({ user, body, params, query }) => {
    calls.push("handler");
    return { data: { by: user.id, decision: body.decision, id: params.id, query } };
  });

  it("enchaîne identité et rôle, limitation de débit, puis exécution", async () => {
    const response = await route(post('{"decision":"approved"}'), context({ id: "42" }));

    expect(response.status).toBe(200);
    expect(calls).toEqual(["role:moderator,admin", "rate-limit", "handler"]);
  });

  it("répond en JSON normalisé, avec l'identifiant de requête et sans cache", async () => {
    const response = await route(post('{"decision":"approved"}'), context({ id: "42" }));
    const body = (await response.json()) as { requestId: string };

    expect(body).toEqual({ data: { by: "awa", decision: "approved", id: "42", query: {} }, requestId: body.requestId });
    expect(body.requestId).toMatch(/^[0-9a-f-]{36}$/);
    expect(response.headers.get("x-request-id")).toBe(body.requestId);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("lit les paramètres d'URL, les clés répétées en tableau", async () => {
    const request = post('{"decision":"approved"}', {}, "/api/trees/42?note=ok&tag=a&tag=b&tag=c");

    const response = await route(request, context({ id: "42" }));

    expect(await response.json()).toMatchObject({ data: { query: { note: "ok", tag: ["a", "b", "c"] } } });
  });

  it("refuse une autre méthode, avant tout le reste", async () => {
    const response = await route(new Request("http://localhost:3000/api/trees/42"), context());

    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST");
    expect(calls).toEqual([]);
  });

  it.each(["https://evil.com", "null"])("refuse l'origine %s, avant toute lecture de la session", async (origin) => {
    const response = await route(post('{"decision":"approved"}', { origin }), context({ id: "42" }));

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { code: "INVALID_ORIGIN" } });
    expect(calls).toEqual([]);
  });

  it("ne contrôle pas l'origine d'une lecture", async () => {
    const get = api({ route: "GET /api/public" }, async () => ({ data: "ok" }));

    const response = await get(new Request("http://localhost:3000/api/public"), context());

    expect(response.status).toBe(200);
  });

  it("répond à HEAD avec la route GET", async () => {
    const get = api({ route: "GET /api/public" }, async () => ({ data: "ok" }));

    const response = await get(new Request("http://localhost:3000/api/public", { method: "HEAD" }), context());

    expect(response.status).toBe(200);
  });

  it("une route publique ne lit pas la session et n'a pas d'utilisateur", async () => {
    const get = api({ route: "GET /api/public" }, async ({ user }) => ({ data: { user } }));

    const response = await get(new Request("http://localhost:3000/api/public"), context());

    expect(await response.json()).toMatchObject({ data: { user: null } });
    expect(calls).toEqual(["rate-limit"]);
  });

  it("sans rôle exigé, demande seulement une personne connectée", async () => {
    const get = api({ route: "GET /api/me" }, async ({ user }) => ({ data: user.id }));

    await get(new Request("http://localhost:3000/api/me"), context());

    expect(calls).toEqual(["auth", "rate-limit"]);
  });

  it.each([
    ["à son nom", "awa", 200],
    ["au nom d'un autre compte", "moussa", 409],
  ])("un envoi différé %s", async (_name, owner, status) => {
    const post = api({ route: "GET /api/me" }, async ({ user }) => ({ data: user.id }));

    const response = await post(
      new Request("http://localhost:3000/api/me", { headers: { "x-ptm-owner": owner } }),
      context(),
    );

    expect(response.status).toBe(status);
    // Refusé avant la limitation de débit et l'exécution.
    expect(calls).toEqual(status === 200 ? ["auth", "rate-limit"] : ["auth"]);
    if (status === 409) expect(await response.json()).toMatchObject({ error: { code: "ACCOUNT_MISMATCH" } });
  });

  it.each([
    ["UNAUTHENTICATED", 401],
    ["FORBIDDEN", 403],
    ["ACCOUNT_SUSPENDED", 403],
  ] as const)("%s donne %i, sans limitation de débit ni exécution", async (code, status) => {
    guards.requireRole.mockRejectedValue(new AppError(code));

    const response = await route(post('{"decision":"approved"}'), context({ id: "42" }));

    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ error: { code } });
    expect(calls).toEqual([]);
  });

  it("au-delà de la limite de débit : 429 avec Retry-After, sans exécution", async () => {
    enforceRateLimit.mockRejectedValue(new AppError("RATE_LIMITED", { retryAfterSeconds: 42 }));

    const response = await route(post('{"decision":"approved"}'), context({ id: "42" }));

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("42");
    expect(calls).not.toContain("handler");
  });

  it("compte la tentative sous la clé de la route et pour la personne", async () => {
    await route(post('{"decision":"approved"}'), context({ id: "42" }));

    expect(enforceRateLimit).toHaveBeenCalledWith(rateLimit, {
      scope: "POST /api/trees/[id]",
      headers: expect.any(Headers),
      userId: "awa",
    });
  });

  it.each([
    ["valeur hors liste", '{"decision":"peut-être"}', { id: "42" }, ["body.decision"]],
    ["champ manquant", "{}", { id: "42" }, ["body.decision"]],
    ["JSON cassé", "{", { id: "42" }, ["body"]],
    ["paramètre de chemin invalide", '{"decision":"approved"}', { id: "abc" }, ["params.id"]],
  ])("refuse un corps ou un paramètre invalide : %s", async (_name, body, params, fields) => {
    const response = await route(post(body), context(params));

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "VALIDATION_FAILED", fields } });
    expect(calls).not.toContain("handler");
  });

  it("refuse une requête invalide dans ses paramètres d'URL", async () => {
    const strict = api(
      { route: "GET /api/public", schema: { query: z.object({ page: z.coerce.number().int().min(1) }) } },
      async () => ({ data: "ok" }),
    );

    const response = await strict(new Request("http://localhost:3000/api/public?page=0"), context());

    expect(await response.json()).toMatchObject({ error: { code: "VALIDATION_FAILED", fields: ["query.page"] } });
  });

  it("refuse un corps qui n'est pas annoncé en JSON", async () => {
    const response = await route(post("decision=approved", { "content-type": "text/plain" }), context({ id: "42" }));

    expect(response.status).toBe(415);
  });

  it("refuse un corps sans type déclaré", async () => {
    const request = new Request("http://localhost:3000/api/trees/42", {
      method: "POST",
      body: new Uint8Array([123, 125]),
      headers: sameOrigin,
    });

    expect((await route(request, context({ id: "42" }))).status).toBe(415);
  });

  it("refuse un corps annoncé trop lourd, sans le lire", async () => {
    const response = await route(post("{}", { "content-length": "999999" }), context({ id: "42" }));

    expect(response.status).toBe(413);
  });

  it("refuse un corps trop lourd même quand sa taille n'est pas annoncée", async () => {
    const response = await route(post(JSON.stringify({ note: "é".repeat(60_000) })), context({ id: "42" }));

    expect(response.status).toBe(413);
  });

  it("une erreur inattendue donne 500, sans rien révéler au navigateur", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = api({ route: "GET /api/public" }, async () => {
      throw new Error("relation profiles does not exist");
    });

    const response = await broken(new Request("http://localhost:3000/api/public"), context());
    const text = await response.text();

    expect(response.status).toBe(500);
    expect(JSON.parse(text)).toEqual({ error: { code: "INTERNAL" }, requestId: expect.any(String) });
    expect(text).not.toContain("profiles");
    expect(log).toHaveBeenCalledWith(expect.stringContaining("relation profiles does not exist"));
  });

  it("laisse passer les redirections de Next.js", async () => {
    const moved = api({ route: "GET /api/public" }, async () => redirect("/fr"));

    await expect(moved(new Request("http://localhost:3000/api/public"), context())).rejects.toThrow("NEXT_REDIRECT");
  });

  it("une route absente du registre est refusée, sans s'exécuter", async () => {
    const handler = vi.fn();
    const loose = createWithApi({} as Record<string, { auth: "public"; rateLimit: typeof rateLimit }>);
    const forgotten = loose({ route: "GET /api/oubliee" }, handler);

    const response = await forgotten(new Request("http://localhost:3000/api/oubliee"), context());

    expect(response.status).toBe(403);
    expect(handler).not.toHaveBeenCalled();
  });

  it("un nom hérité d'Object n'est pas une route déclarée", async () => {
    const loose = createWithApi({} as Record<string, { auth: "public"; rateLimit: typeof rateLimit }>);
    const trap = loose({ route: "toString" }, vi.fn());

    expect((await trap(new Request("http://localhost:3000/api/x"), context())).status).toBe(403);
  });

  it("withApi est lié au registre de l'application : une route inventée est refusée", async () => {
    const invented = withApi({ route: "GET /api/inventee" as never }, vi.fn());

    expect((await invented(new Request("http://localhost:3000/api/inventee"), context())).status).toBe(403);
  });

  it("donne le statut choisi par le handler", async () => {
    const created = api({ route: "GET /api/public" }, async () => ({ data: null, status: 201 }));

    expect((await created(new Request("http://localhost:3000/api/public"), context())).status).toBe(201);
  });

  describe("cache", () => {
    const get = (path: string) => new Request(`http://localhost:3000${path}`);
    const cached = async () => ({ data: [], maxAgeSeconds: 3600 });

    it("une lecture publique qui le demande peut être gardée en cache", async () => {
      const response = await api({ route: "GET /api/public" }, cached)(get("/api/public"), context());

      expect(response.headers.get("cache-control")).toBe("public, max-age=3600");
    });

    it("sans le demander, elle ne l'est pas", async () => {
      const response = await api({ route: "GET /api/public" }, async () => ({ data: [] }))(get("/api/public"), context());

      expect(response.headers.get("cache-control")).toBe("no-store");
    });

    it("une lecture privée ne l'est jamais, même si la route le demande", async () => {
      const response = await api({ route: "GET /api/me" }, cached)(get("/api/me"), context());

      expect(response.headers.get("cache-control")).toBe("no-store");
    });

    it("une écriture publique non plus", async () => {
      const response = await api({ route: "POST /api/public-form" }, cached)(post("{}", {}, "/api/public-form"), context());

      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
    });

    const shared = async () => ({ data: [], sharedCache: { seconds: 60, staleSeconds: 300 } });

    it("une lecture publique peut être gardée par le CDN, et servie périmée le temps de la rafraîchir", async () => {
      const response = await api({ route: "GET /api/public" }, shared)(get("/api/public"), context());

      expect(response.headers.get("cache-control")).toBe("public, max-age=0, s-maxage=60, stale-while-revalidate=300");
    });

    it("une lecture privée n'est jamais confiée au CDN", async () => {
      const response = await api({ route: "GET /api/me" }, shared)(get("/api/me"), context());

      expect(response.headers.get("cache-control")).toBe("no-store");
    });

    it("une écriture publique non plus, même en le demandant", async () => {
      const response = await api({ route: "POST /api/public-form" }, shared)(post("{}", {}, "/api/public-form"), context());

      expect(response.headers.get("cache-control")).toBe("no-store");
    });

    it("une erreur n'est jamais gardée", async () => {
      const response = await api({ route: "GET /api/public" }, async () => {
        throw new AppError("INTERNAL");
      })(get("/api/public"), context());

      expect(response.status).toBe(500);
      expect(response.headers.get("cache-control")).toBe("no-store");
    });
  });

  describe("empreinte (ETag)", () => {
    const get = (headers: Record<string, string> = {}) => new Request("http://localhost:3000/api/public", { headers });
    const route = (data: unknown) =>
      api({ route: "GET /api/public" }, async () => ({ data, sharedCache: { seconds: 60, staleSeconds: 300 } }));

    it("des données inchangées ne sont pas renvoyées une seconde fois", async () => {
      const first = await route([1, 2])(get(), context());
      const tag = first.headers.get("etag")!;
      expect(tag).toMatch(/^W\/"[0-9a-f]{32}"$/);

      const again = await route([1, 2])(get({ "if-none-match": tag }), context());

      expect(again.status).toBe(304);
      expect(await again.text()).toBe("");
      expect(again.headers.get("etag")).toBe(tag);
      expect(again.headers.get("cache-control")).toBe(first.headers.get("cache-control"));
    });

    it("des données qui ont changé le sont", async () => {
      const tag = (await route([1])(get(), context())).headers.get("etag")!;

      const changed = await route([1, 2])(get({ "if-none-match": `"autre", ${tag}` }), context());

      expect(changed.status).toBe(200);
      expect((await changed.json()).data).toEqual([1, 2]);
    });

    it("une réponse jamais gardée n'a pas d'empreinte", async () => {
      const response = await api({ route: "GET /api/me" }, async () => ({ data: [1], maxAgeSeconds: 60 }))(
        new Request("http://localhost:3000/api/me"),
        context(),
      );

      expect(response.headers.get("etag")).toBeNull();
    });
  });

  describe("réponse qui n'est pas du JSON (une image)", () => {
    const image = () => new Response("png", { headers: { "content-type": "image/png", "cache-control": "public, max-age=60" } });
    const get = () => new Request("http://localhost:3000/api/public");

    it("est rendue telle quelle, avec l'identifiant de requête, après les contrôles", async () => {
      const response = await api({ route: "GET /api/public" }, async () => ({ data: null, response: image() }))(get(), context());

      expect(calls).toEqual(["rate-limit"]);
      expect(response.headers.get("content-type")).toBe("image/png");
      expect(response.headers.get("cache-control")).toBe("public, max-age=60");
      expect(response.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
      expect(await response.text()).toBe("png");
    });

    it("n'est pas produite quand la limite de débit refuse", async () => {
      enforceRateLimit.mockRejectedValue(new AppError("RATE_LIMITED"));
      const handler = vi.fn(async () => ({ data: null, response: image() }));

      const response = await api({ route: "GET /api/public" }, handler)(get(), context());

      expect(response.status).toBe(429);
      expect(handler).not.toHaveBeenCalled();
    });
  });

  describe("audit", () => {
    const audit = { action: "tree.decide" as AuditAction, entity: "plantation" };

    it("inscrit l'action réussie au journal", async () => {
      const audited = api({ route: "POST /api/trees/[id]", audit }, async () => ({ data: null, entityId: "42" }));

      await audited(post("{}"), context({ id: "42" }));

      expect(recordAudit).toHaveBeenCalledWith({
        ...audit,
        entityId: "42",
        actorId: "awa",
        headers: expect.any(Headers),
        metadata: { requestId: expect.any(String) },
      });
    });

    it("sans objet ni personne, inscrit des valeurs vides", async () => {
      const audited = api({ route: "GET /api/public", audit }, async () => ({ data: null }));

      await audited(new Request("http://localhost:3000/api/public"), context());

      expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entityId: null, actorId: null }));
    });

    it("n'inscrit rien quand l'action a échoué", async () => {
      const audited = api({ route: "POST /api/trees/[id]", audit }, async () => {
        throw new AppError("CONFLICT");
      });

      expect((await audited(post("{}"), context())).status).toBe(409);
      expect(recordAudit).not.toHaveBeenCalled();
    });
  });

  describe("tâche planifiée", () => {
    const run = api({ route: "GET /api/cron/tache" }, async () => ({ data: "faite" }));
    const call = (authorization?: string) =>
      new Request("http://localhost:3000/api/cron/tache", { headers: authorization ? { authorization } : {} });

    beforeEach(() => {
      vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
      vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "cle-de-test");
      vi.stubEnv("IP_HASH_SALT", "sel-de-test-unitaire");
    });
    afterEach(() => vi.unstubAllEnvs());

    it("s'exécute avec le secret, sans session ni Origin", async () => {
      vi.stubEnv("CRON_SECRET", "secret-de-tache-planifiee");
      expect((await run(call("Bearer secret-de-tache-planifiee"), context())).status).toBe(200);
    });

    it.each([undefined, "Bearer autre-secret-de-tache", "secret-de-tache-planifiee"])("refuse %s", async (authorization) => {
      vi.stubEnv("CRON_SECRET", "secret-de-tache-planifiee");
      expect((await run(call(authorization), context())).status).toBe(401);
    });
  });

  describe("webhook", () => {
    const hook = (verifySignature?: (raw: string, headers: Headers) => boolean) =>
      api(
        {
          route: "POST /api/webhooks/paiement",
          schema: { body: z.object({ montant: z.number() }) },
          ...(verifySignature ? { verifySignature } : {}),
        },
        async ({ body }) => ({ data: body.montant }),
      );

    const call = (body = '{"montant":5000}') =>
      new Request("http://localhost:3000/api/webhooks/paiement", { method: "POST", body });

    it("accepte une requête signée, sans Origin ni session, et vérifie le corps brut", async () => {
      const verify = vi.fn().mockReturnValue(true);

      const response = await hook(verify)(call(), context());

      expect(response.status).toBe(200);
      expect(verify).toHaveBeenCalledWith('{"montant":5000}', expect.any(Headers));
    });

    it("refuse une signature invalide", async () => {
      expect((await hook(() => false)(call(), context())).status).toBe(401);
    });

    it("refuse tout quand la route n'a pas de vérification de signature", async () => {
      expect((await hook()(call(), context())).status).toBe(401);
    });
  });
});

describe("withAction", () => {
  const action = createWithAction({
    "contact.send": { auth: "public", rateLimit },
    "profile.update": { auth: "user", rateLimit },
    "tree.decide": { auth: "user", roles: ["moderator"], rateLimit },
  });

  const schema = z.object({ ville: z.string().min(2) });
  const update = action({ action: "profile.update", schema }, async ({ input, user }) => {
    calls.push("handler");
    return { data: `${user.id}:${input.ville}` };
  });

  it("enchaîne identité, limitation de débit, validation, exécution", async () => {
    await expect(update({ ville: "Kafountine" })).resolves.toEqual({ ok: true, data: "awa:Kafountine" });
    expect(calls).toEqual(["auth", "rate-limit", "handler"]);
  });

  it("vérifie le rôle quand le registre en exige un", async () => {
    const decide = action({ action: "tree.decide", schema }, async () => ({ data: null }));

    await decide({ ville: "Diannah" });

    expect(calls).toEqual(["role:moderator", "rate-limit"]);
  });

  it("une action publique n'a pas d'utilisateur", async () => {
    const send = action({ action: "contact.send", schema }, async ({ user }) => ({ data: user }));

    await expect(send({ ville: "Diannah" })).resolves.toEqual({ ok: true, data: null });
    expect(calls).toEqual(["rate-limit"]);
  });

  it("refuse une origine étrangère, avant toute lecture de la session", async () => {
    incoming.headers = new Headers({ origin: "https://evil.com", host: "localhost:3000" });

    await expect(update({ ville: "Kafountine" })).resolves.toEqual({
      ok: false,
      error: { code: "INVALID_ORIGIN" },
      requestId: expect.any(String),
    });
    expect(calls).toEqual([]);
  });

  it("refuse une saisie invalide, en nommant les champs", async () => {
    await expect(update({ ville: "x" })).resolves.toMatchObject({
      ok: false,
      error: { code: "VALIDATION_FAILED", fields: ["ville"] },
    });
    expect(calls).not.toContain("handler");
  });

  it("lit un FormData, seul ou après l'état précédent de useActionState", async () => {
    const form = new FormData();
    form.set("ville", "Ziguinchor");
    form.set("$ACTION_ID_abc", "");

    await expect(update(form)).resolves.toEqual({ ok: true, data: "awa:Ziguinchor" });
    await expect(update(null, form)).resolves.toEqual({ ok: true, data: "awa:Ziguinchor" });
  });

  it("un champ répété dans un FormData devient un tableau", async () => {
    const form = new FormData();
    form.append("tag", "a");
    form.append("tag", "b");
    const tags = action({ action: "contact.send", schema: z.object({ tag: z.array(z.string()) }) }, async ({ input }) => ({
      data: input.tag,
    }));

    await expect(tags(form)).resolves.toEqual({ ok: true, data: ["a", "b"] });
  });

  it("rend le délai d'attente quand la limite de débit est dépassée", async () => {
    enforceRateLimit.mockRejectedValue(new AppError("RATE_LIMITED", { retryAfterSeconds: 90 }));

    await expect(update({ ville: "Kafountine" })).resolves.toMatchObject({
      ok: false,
      error: { code: "RATE_LIMITED", retryAfterSeconds: 90 },
    });
  });

  it("une erreur inattendue ne révèle que INTERNAL, et part dans les journaux", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = action({ action: "contact.send", schema }, async () => {
      throw new Error("colonne secrète absente");
    });

    const result = await broken({ ville: "Diannah" });

    expect(result).toEqual({ ok: false, error: { code: "INTERNAL" }, requestId: expect.any(String) });
    expect(log).toHaveBeenCalledWith(expect.stringContaining("action.error"));
  });

  it("laisse passer les redirections de Next.js", async () => {
    const moved = action({ action: "contact.send", schema }, async () => redirect("/fr"));

    await expect(moved({ ville: "Diannah" })).rejects.toThrow("NEXT_REDIRECT");
  });

  it("inscrit l'action réussie au journal", async () => {
    const audit = { action: "profile.update", entity: "profile" } as const;
    const audited = action({ action: "profile.update", schema, audit }, async () => ({ data: null, entityId: "awa" }));

    await audited({ ville: "Diannah" });

    expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ ...audit, entityId: "awa", actorId: "awa" }));
  });

  it("sans objet ni personne, inscrit des valeurs vides", async () => {
    const audit = { action: "contact.send", entity: "contact" } as const;
    const audited = action({ action: "contact.send", schema, audit }, async () => ({ data: null }));

    await audited({ ville: "Diannah" });

    expect(recordAudit).toHaveBeenCalledWith(expect.objectContaining({ entityId: null, actorId: null }));
  });

  it("une action absente du registre est refusée, sans s'exécuter", async () => {
    const handler = vi.fn();
    const forgotten = withAction({ action: "oubliee" as never, schema }, handler);

    await expect(forgotten({ ville: "Diannah" })).resolves.toMatchObject({ ok: false, error: { code: "FORBIDDEN" } });
    expect(handler).not.toHaveBeenCalled();
  });
});
