// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import { logger, redact } from "@/lib/security/logger";

// Fabriqué à l'exécution : un jeton écrit en clair ici ferait échouer check:secrets.
const jwt = ["eyJhbGciOiJIUzI1NiJ9", "eyJzdWIiOiJhd2EifQ", "c2lnbmF0dXJl"].join(".");

describe("redact", () => {
  it.each([
    ["une adresse e-mail", "échec pour awa.diatta@example.sn", "échec pour [e-mail]"],
    ["une adresse encodée dans une URL", "GET /x?e=awa%40example.sn", "GET /x?e=[e-mail]"],
    ["un jeton JWT", `session ${jwt} expirée`, "session [jeton] expirée"],
    ["un en-tête Bearer", "Bearer abc123def", "Bearer [jeton]"],
    ["une clé secrète Supabase", `clé ${"sb_secret"}_abcDEF123`, "clé [clé]"],
    ["une clé publiable Supabase", `clé ${"sb_publishable"}_abcDEF123`, "clé [clé]"],
    ["un code dans une URL", "/callback?code=123456&lang=fr", "/callback?code=[masqué]&lang=fr"],
    ["un jeton dans un fragment", "/retour#access_token=abc.def", "/retour#access_token=[masqué]"],
    ["un mot de passe dans une chaîne de connexion", "postgres://admin:motdepasse@db:5432/x", "postgres://[masqué]@db:5432/x"],
  ])("masque %s", (_name, input, expected) => {
    expect(redact(input)).toBe(expected);
  });

  it.each([
    "password",
    "newPassword",
    "mot_de_passe",
    "access_token",
    "refreshToken",
    "Authorization",
    "cookie",
    "apikey",
    "api_key",
    "otp",
    "clientSecret",
    "signature",
    "IP_HASH_SALT",
  ])("masque entièrement la propriété %s", (key) => {
    expect(redact({ [key]: "valeur-sensible" })).toEqual({ [key]: "[masqué]" });
  });

  it("descend dans les objets et les tableaux", () => {
    expect(redact({ user: { contact: ["awa@example.sn"], age: 30, actif: true, ville: null } })).toEqual({
      user: { contact: ["[e-mail]"], age: 30, actif: true, ville: null },
    });
  });

  it("déplie une erreur, sa cause et ses propriétés, masquées elles aussi", () => {
    const error = Object.assign(new Error("compte awa@example.sn introuvable", { cause: { token: "abc" } }), {
      code: "23505",
    });
    expect(redact(error)).toMatchObject({
      name: "Error",
      message: "compte [e-mail] introuvable",
      code: "23505",
      cause: { token: "[masqué]" },
      stack: expect.stringContaining("[e-mail]"),
    });
  });

  it("lit les en-têtes, les Map et les paramètres d'URL", () => {
    expect(redact(new Headers({ authorization: "x", accept: "text/html" }))).toEqual({
      authorization: "[masqué]",
      accept: "text/html",
    });
    expect(redact(new Map([["secret", "x"]]))).toEqual({ secret: "[masqué]" });
    expect(redact(new URLSearchParams({ q: "awa@example.sn" }))).toEqual({ q: "[e-mail]" });
  });

  it("coupe les cycles sans confondre un objet cité deux fois", () => {
    const shared = { id: 1 };
    const loop: Record<string, unknown> = { a: shared, b: shared };
    loop.self = loop;
    expect(redact(loop)).toEqual({ a: { id: 1 }, b: { id: 1 }, self: "[circulaire]" });
  });

  it("limite la profondeur, la longueur des textes et le nombre d'éléments", () => {
    expect(redact({ a: { b: { c: { d: { e: { f: { g: 1 } } } } } } })).toEqual({
      a: { b: { c: { d: { e: { f: "[trop profond]" } } } } },
    });
    expect(redact("x".repeat(5000))).toHaveLength(4001);
    expect(redact(Array.from({ length: 80 }, (_, index) => index))).toHaveLength(50);
  });

  it.each([
    [10n, "10"],
    [() => 1, "[function]"],
    [Symbol("x"), "[symbol]"],
    [new Date("2026-12-16T10:00:00Z"), "2026-12-16T10:00:00.000Z"],
    [new Date("invalide"), null],
    [undefined, undefined],
    [42, 42],
  ])("rend %s sous une forme écrivable", (input, expected) => {
    expect(redact(input)).toEqual(expected);
  });

  it("omet les propriétés absentes", () => {
    expect(redact({ a: undefined, b: 1 })).toEqual({ b: 1 });
  });
});

describe("logger", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it.each(["info", "warn", "error"] as const)("%s écrit une ligne JSON masquée", (level) => {
    vi.useFakeTimers({ now: new Date("2026-12-16T10:00:00Z") });
    const output = vi.spyOn(console, level).mockImplementation(() => {});

    logger[level]("auth.failed", { email: "awa@example.sn", password: "Arbre", attempt: 3 });

    expect(output).toHaveBeenCalledOnce();
    expect(JSON.parse(output.mock.calls[0]![0] as string)).toEqual({
      level,
      time: "2026-12-16T10:00:00.000Z",
      event: "auth.failed",
      email: "[e-mail]",
      password: "[masqué]",
      attempt: 3,
    });
  });

  it("ne laisse pas le contexte réécrire le niveau ni le nom de l'événement", () => {
    const output = vi.spyOn(console, "info").mockImplementation(() => {});

    logger.info("vrai", { level: "error", event: "faux" });

    expect(JSON.parse(output.mock.calls[0]![0] as string)).toMatchObject({ level: "info", event: "vrai" });
  });

  it("fonctionne sans contexte", () => {
    const output = vi.spyOn(console, "warn").mockImplementation(() => {});

    logger.warn("seul");

    expect(JSON.parse(output.mock.calls[0]![0] as string)).toMatchObject({ event: "seul" });
  });
});
