// @vitest-environment node
// Adresse IP, limitation de débit, journal d'audit et Turnstile, sans base ni réseau.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AuditAction } from "@/constants/audit";
import { recordAudit } from "@/lib/security/audit";
import { clientIpHash, getClientIp, networkOf } from "@/lib/security/ip";
import { enforceRateLimit } from "@/lib/security/rate-limit";
import { requireTurnstile, verifyTurnstile } from "@/lib/security/turnstile";
import { insertAuditLog } from "@/services/security/audit-store";
import { consumeRateLimit } from "@/services/security/rate-limit-store";

const rpc = vi.hoisted(() => vi.fn());
const insert = vi.hoisted(() => vi.fn());
const from = vi.hoisted(() => vi.fn(() => ({ insert })));

vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabase: () => ({ rpc, from }),
}));

const rule = { max: 5, windowSeconds: 60 };
const allowed = { data: [{ allowed: true, remaining: 4, retry_after_seconds: 0 }], error: null };
const refused = (seconds: number) => ({
  data: [{ allowed: false, remaining: 0, retry_after_seconds: seconds }],
  error: null,
});

const vercel = (ip: string) => new Headers({ "x-vercel-forwarded-for": ip });

beforeEach(() => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "cle-de-test");
  vi.stubEnv("IP_HASH_SALT", "sel-de-test-unitaire");
  vi.stubEnv("TURNSTILE_SECRET_KEY", "");
  vi.stubEnv("VERCEL", "1");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  rpc.mockReset();
  insert.mockReset();
  from.mockClear();
});

describe("adresse IP", () => {
  it.each([
    [{ "x-vercel-forwarded-for": "41.82.10.7" }, "41.82.10.7"],
    [{ "x-vercel-forwarded-for": " 41.82.10.7 , 10.0.0.1" }, "41.82.10.7"],
    [{ "x-real-ip": "2001:db8::1" }, "2001:db8::1"],
    [{ "x-vercel-forwarded-for": "41.82.10.7", "x-real-ip": "1.1.1.1" }, "41.82.10.7"],
    [{ "x-real-ip": "pas une adresse" }, null],
    [{ "x-real-ip": "" }, null],
    [{ "x-forwarded-for": "41.82.10.7" }, null],
    [{}, null],
  ] as [Record<string, string>, string | null][])("derrière Vercel, %j donne %s", (headers, expected) => {
    expect(getClientIp(new Headers(headers))).toBe(expected);
  });

  it("hors de Vercel, aucun en-tête n'est cru", () => {
    vi.stubEnv("VERCEL", "");
    expect(getClientIp(vercel("41.82.10.7"))).toBeNull();
  });

  it.each([
    ["41.82.10.7", "41.82.10.7"],
    ["::ffff:41.82.10.7", "41.82.10.7"],
    ["2001:db8:85a3:8d3:1319:8a2e:370:7348", "2001:db8:85a3:8d3::/64"],
    ["2001:0DB8:85A3:08D3::1", "2001:db8:85a3:8d3::/64"],
    ["2001:db8::1", "2001:db8:0:0::/64"],
    ["::1", "0:0:0:0::/64"],
    ["fe80::", "fe80:0:0:0::/64"],
  ])("%s compte comme %s", (address, expected) => {
    expect(networkOf(address)).toBe(expected);
  });

  it("l'empreinte est un SHA-256 salé, stable et sans l'adresse", () => {
    const hash = clientIpHash(vercel("41.82.10.7"));

    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).toBe(clientIpHash(vercel("41.82.10.7")));
    expect(hash).not.toBe(clientIpHash(vercel("41.82.10.8")));

    vi.stubEnv("IP_HASH_SALT", "un-autre-sel-de-test");
    expect(clientIpHash(vercel("41.82.10.7"))).not.toBe(hash);
  });

  it("deux adresses du même bloc IPv6 ont la même empreinte", () => {
    expect(clientIpHash(vercel("2001:db8:1:2::a"))).toBe(clientIpHash(vercel("2001:db8:1:2::b")));
  });

  it("sans adresse connue, il y a quand même une empreinte", () => {
    expect(clientIpHash(new Headers())).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("consumeRateLimit", () => {
  it("appelle check_rate_limit avec la règle", async () => {
    rpc.mockResolvedValue(allowed);

    await expect(consumeRateLimit("cle", rule)).resolves.toEqual({ allowed: true, retryAfterSeconds: 0 });
    expect(rpc).toHaveBeenCalledWith("check_rate_limit", { key: "cle", max: 5, window_seconds: 60, block_seconds: 0 });
  });

  it("transmet la durée de blocage", async () => {
    rpc.mockResolvedValue(refused(900));

    await expect(consumeRateLimit("cle", { ...rule, blockSeconds: 900 })).resolves.toEqual({
      allowed: false,
      retryAfterSeconds: 900,
    });
    expect(rpc).toHaveBeenCalledWith("check_rate_limit", expect.objectContaining({ block_seconds: 900 }));
  });

  it.each([
    ["la base répond une erreur", { data: null, error: { message: "boom" } }],
    ["la base ne rend aucune ligne", { data: [], error: null }],
  ])("refuse de laisser passer quand %s", async (_name, response) => {
    rpc.mockResolvedValue(response);

    await expect(consumeRateLimit("cle", rule)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  const outage = (status: number) => ({
    data: null,
    error: { message: "An invalid response was received from the upstream server" },
    status,
  });

  // Une connexion fermée entre la passerelle et PostgREST donne une 502 isolée.
  it.each([0, 502, 503, 504])("réessaie une fois après une panne de passerelle (%i)", async (status) => {
    rpc.mockResolvedValueOnce(outage(status)).mockResolvedValueOnce(allowed);

    await expect(consumeRateLimit("cle", rule)).resolves.toEqual({ allowed: true, retryAfterSeconds: 0 });
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it("refuse de laisser passer quand la panne se répète, sans insister", async () => {
    rpc.mockResolvedValue(outage(502));

    await expect(consumeRateLimit("cle", rule)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it.each([400, 401, 500])("ne réessaie pas une erreur qui ne vient pas de la passerelle (%i)", async (status) => {
    rpc.mockResolvedValue(outage(status));

    await expect(consumeRateLimit("cle", rule)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(rpc).toHaveBeenCalledOnce();
  });
});

describe("enforceRateLimit", () => {
  const scope = "POST /api/essai";

  it("pour un visiteur, ne compte que l'adresse, sous forme d'empreinte", async () => {
    rpc.mockResolvedValue(allowed);
    const headers = vercel("41.82.10.7");

    await enforceRateLimit(rule, { scope, headers, userId: null });

    expect(rpc).toHaveBeenCalledOnce();
    expect(rpc).toHaveBeenCalledWith(
      "check_rate_limit",
      expect.objectContaining({ key: `${scope}|ip:${clientIpHash(headers)}` }),
    );
  });

  it("pour une personne connectée, compte aussi le compte", async () => {
    rpc.mockResolvedValue(allowed);

    await enforceRateLimit(rule, { scope, headers: vercel("41.82.10.7"), userId: "awa" });

    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenCalledWith("check_rate_limit", expect.objectContaining({ key: `${scope}|user:awa` }));
  });

  it("lève RATE_LIMITED avec le plus long des délais", async () => {
    rpc.mockResolvedValueOnce(refused(30)).mockResolvedValueOnce(refused(120));

    await expect(enforceRateLimit(rule, { scope, headers: new Headers(), userId: "awa" })).rejects.toMatchObject({
      code: "RATE_LIMITED",
      status: 429,
      retryAfterSeconds: 120,
    });
  });

  it("refuse dès qu'une seule des deux limites est dépassée", async () => {
    rpc.mockResolvedValueOnce(allowed).mockResolvedValueOnce(refused(15));

    await expect(enforceRateLimit(rule, { scope, headers: new Headers(), userId: "awa" })).rejects.toMatchObject({
      code: "RATE_LIMITED",
      retryAfterSeconds: 15,
    });
  });
});

describe("journal d'audit", () => {
  it("insère la ligne telle quelle", async () => {
    insert.mockResolvedValue({ error: null });
    const row = { action: "plantation.approve", entity: "plantation" };

    await insertAuditLog(row);

    expect(from).toHaveBeenCalledWith("audit_logs");
    expect(insert).toHaveBeenCalledWith(row);
  });

  it("signale un refus de la base", async () => {
    insert.mockResolvedValue({ error: { message: "refus" } });

    await expect(insertAuditLog({ action: "a", entity: "b" })).rejects.toThrow("audit_logs");
  });

  it("enregistre l'auteur, l'empreinte de l'adresse et des métadonnées masquées", async () => {
    insert.mockResolvedValue({ error: null });
    const headers = vercel("41.82.10.7");

    await recordAudit({
      action: "profile.update",
      entity: "profile",
      entityId: "42",
      actorId: "awa",
      headers,
      metadata: { email: "awa@example.sn", token: "abc", champ: "ville" },
    });

    expect(insert).toHaveBeenCalledWith({
      action: "profile.update",
      entity: "profile",
      entity_id: "42",
      actor_id: "awa",
      ip_hash: clientIpHash(headers),
      metadata: { email: "[e-mail]", token: "[masqué]", champ: "ville" },
    });
  });

  it("sans objet ni métadonnées, enregistre des valeurs vides", async () => {
    insert.mockResolvedValue({ error: null });

    await recordAudit({ action: "session.end" as AuditAction, entity: "session", actorId: null, headers: new Headers() });

    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ entity_id: null, actor_id: null, metadata: {} }));
  });

  it("un échec d'écriture est journalisé sans faire échouer l'appelant", async () => {
    insert.mockResolvedValue({ error: { message: "refus" } });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      recordAudit({ action: "profile.update", entity: "profile", actorId: "awa", headers: new Headers() }),
    ).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledWith(expect.stringContaining("audit.write_failed"));
  });
});

describe("Turnstile", () => {
  const answer = (body: unknown, init: ResponseInit = {}) => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json(body, init));
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  };

  beforeEach(() => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret-de-test");
  });

  it("succès : valide, après avoir envoyé le jeton et le secret à Cloudflare", async () => {
    const fetchMock = answer({ success: true });

    await expect(verifyTurnstile("jeton-du-widget", "41.82.10.7")).resolves.toBe("valid");

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    expect(Object.fromEntries(init.body as URLSearchParams)).toEqual({
      secret: "secret-de-test",
      response: "jeton-du-widget",
      remoteip: "41.82.10.7",
    });
  });

  it("n'envoie pas d'adresse quand elle est inconnue", async () => {
    const fetchMock = answer({ success: true });

    await verifyTurnstile("jeton-du-widget");

    expect((fetchMock.mock.calls[0] as [string, RequestInit])[1].body).not.toContain("remoteip");
  });

  it.each([
    ["jeton refusé", { success: false, "error-codes": ["invalid-input-response"] }],
    ["jeton déjà utilisé", { success: false, "error-codes": ["timeout-or-duplicate"] }],
    ["refus sans code", { success: false }],
  ])("échec : %s", async (_name, body) => {
    answer(body);

    await expect(verifyTurnstile("jeton-du-widget")).resolves.toBe("invalid");
  });

  it.each([undefined, null, "", 12, "x".repeat(3000)])("échec sans appel réseau pour %j", async (token) => {
    const fetchMock = answer({ success: true });

    await expect(verifyTurnstile(token)).resolves.toBe("invalid");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(["internal-error", "invalid-input-secret", "missing-input-secret", "bad-request"])(
    "indisponible : Cloudflare répond %s",
    async (code) => {
      answer({ success: false, "error-codes": [code] });

      await expect(verifyTurnstile("jeton-du-widget")).resolves.toBe("unavailable");
    },
  );

  it("indisponible : réponse HTTP en erreur", async () => {
    answer({}, { status: 502 });

    await expect(verifyTurnstile("jeton-du-widget")).resolves.toBe("unavailable");
  });

  // Vu en ligne le 2026-12-22 : une mauvaise clé secrète donne un 400, et le journal n'en disait
  // pas la raison.
  it("journalise la raison que donne Cloudflare avec une réponse HTTP en erreur", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    answer({ success: false, "error-codes": ["invalid-input-secret"] }, { status: 400 });

    await expect(verifyTurnstile("jeton-du-widget")).resolves.toBe("unavailable");

    expect(log).toHaveBeenCalledWith(expect.stringContaining("invalid-input-secret"));
    expect(log).not.toHaveBeenCalledWith(expect.stringContaining("secret-de-test"));
  });

  it("indisponible : page d'erreur qui n'est pas du JSON", async () => {
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>502</html>", { status: 502 })));

    await expect(verifyTurnstile("jeton-du-widget")).resolves.toBe("unavailable");

    expect(log).toHaveBeenCalledWith(expect.stringContaining("turnstile.http_error"));
  });

  it("indisponible : réseau coupé ou délai dépassé", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new DOMException("trop long", "TimeoutError")));

    await expect(verifyTurnstile("jeton-du-widget")).resolves.toBe("unavailable");
  });

  it("indisponible : clé secrète non configurée", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "");
    const fetchMock = answer({ success: true });

    await expect(verifyTurnstile("jeton-du-widget")).resolves.toBe("unavailable");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("requireTurnstile laisse passer un jeton valide", async () => {
    answer({ success: true });

    await expect(requireTurnstile("jeton-du-widget")).resolves.toBeUndefined();
  });

  it("requireTurnstile refuse un jeton invalide", async () => {
    answer({ success: false });

    await expect(requireTurnstile("jeton-du-widget")).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("requireTurnstile refuse aussi quand le service est indisponible", async () => {
    answer({}, { status: 500 });

    await expect(requireTurnstile("jeton-du-widget")).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});
