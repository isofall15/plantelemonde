// @vitest-environment node
// Le proxy (redirections, CSP, cookies) et les en-têtes de sécurité, sans serveur ni réseau.
import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import nextConfig from "../../../next.config";
import { contentSecurityPolicy, galleryFilterParams, headerRules, marketplaceFilterParams } from "@/lib/security/headers";
import { refreshSession } from "@/lib/supabase/proxy-session";
import { DATA_SAVER_BOOT_HASH } from "@/lib/utils/data-saver";
import { config, proxy } from "@/proxy";

type CookieAdapter = {
  getAll: () => { name: string; value: string }[];
  setAll: (cookies: { name: string; value: string; options: object }[], headers: Record<string, string>) => void;
};

const auth = vi.hoisted(() => ({ getUser: vi.fn(), created: vi.fn() }));
const i18n = vi.hoisted(() => vi.fn());

vi.mock("@supabase/ssr", () => ({
  createServerClient: (url: string, key: string, options: { cookies: unknown }) => {
    auth.created(url, key, options);
    return { auth: { getUser: auth.getUser } };
  },
}));

vi.mock("next-intl/middleware", () => ({ default: () => i18n }));

const origin = "https://www.plantelemonde.com";
const sessionCookie = "sb-abc-auth-token";

function request(path: string, cookies: Record<string, string> = {}) {
  const cookie = Object.entries(cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
  return new NextRequest(origin + path, { headers: cookie ? { cookie } : {} });
}

const signedIn = { [sessionCookie]: "jeton" };
const user = { data: { user: { id: "awa" } }, error: null };
const refused = { data: { user: null }, error: new AuthApiError("invalide", 401, "bad_jwt") };

/** Fait « renouveler » la session : la bibliothèque écrit ses cookies pendant getUser. */
function renewing(cookies: { name: string; value: string; options: object }[]) {
  auth.getUser.mockImplementation(async () => {
    const options = auth.created.mock.calls.at(-1)![2] as { cookies: CookieAdapter };
    options.cookies.setAll(cookies, { "Cache-Control": "private, no-store" });
    return user;
  });
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", origin);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "cle-anonyme");
  i18n.mockImplementation(() => NextResponse.next());
  auth.getUser.mockResolvedValue(user);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe("refreshSession", () => {
  it("sans cookie de session, n'appelle pas Supabase", async () => {
    const session = await refreshSession(request("/fr", { NEXT_LOCALE: "fr" }));

    expect(session.state).toBe("anonymous");
    expect(auth.created).not.toHaveBeenCalled();
  });

  it("vérifie la session auprès de Supabase Auth, avec la clé anonyme", async () => {
    const session = await refreshSession(request("/fr", signedIn));

    expect(session.state).toBe("authenticated");
    expect(auth.created).toHaveBeenCalledWith("https://abc.supabase.co", "cle-anonyme", expect.any(Object));
    expect(auth.getUser).toHaveBeenCalledOnce();
  });

  it("une session refusée vaut une absence de session", async () => {
    auth.getUser.mockResolvedValue(refused);

    expect((await refreshSession(request("/fr", signedIn))).state).toBe("anonymous");
  });

  it.each([
    ["le réseau tombe", new AuthRetryableFetchError("coupé", 0)],
    ["Supabase Auth répond 503", new AuthApiError("panne", 503, "unexpected_failure")],
  ])("l'état reste inconnu quand %s", async (_name, error) => {
    auth.getUser.mockResolvedValue({ data: { user: null }, error });

    expect((await refreshSession(request("/fr", signedIn))).state).toBe("unknown");
  });

  it("une erreur sans statut ne passe pas pour une panne", async () => {
    auth.getUser.mockResolvedValue({ data: { user: null }, error: { name: "AuthError", message: "?" } });

    expect((await refreshSession(request("/fr", signedIn))).state).toBe("anonymous");
  });

  it("reporte les cookies renouvelés sur la requête et, en HttpOnly, sur la réponse", async () => {
    renewing([{ name: sessionCookie, value: "nouveau", options: { httpOnly: false, maxAge: 60 } }]);
    const incoming = request("/fr", signedIn);

    const session = await refreshSession(incoming);
    const response = NextResponse.next();
    session.apply(response);

    expect(incoming.cookies.get(sessionCookie)?.value).toBe("nouveau");
    expect(response.cookies.get(sessionCookie)).toMatchObject({
      value: "nouveau",
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60,
    });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("retire de la requête un cookie effacé", async () => {
    renewing([{ name: sessionCookie, value: "", options: { maxAge: 0 } }]);
    const incoming = request("/fr", signedIn);

    const session = await refreshSession(incoming);
    const response = NextResponse.next();
    session.apply(response);

    expect(incoming.cookies.has(sessionCookie)).toBe(false);
    expect(response.cookies.get(sessionCookie)?.maxAge).toBe(0);
  });
});

describe("proxy", () => {
  const location = (response: NextResponse) => {
    const value = response.headers.get("location");
    if (!value) return null;
    const { pathname, search } = new URL(value);
    return pathname + search;
  };

  it.each([
    ["/fr/dashboard", "/fr/connexion?next=%2Ffr%2Fdashboard"],
    ["/fr/dashboard/plantations?tri=date", "/fr/connexion?next=%2Ffr%2Fdashboard%2Fplantations%3Ftri%3Ddate"],
    ["/en/admin", "/en/login?next=%2Fen%2Fadmin"],
    ["/en/plant", "/en/login?next=%2Fen%2Fplant"],
  ])("renvoie un visiteur de %s vers %s", async (path, destination) => {
    const response = await proxy(request(path));

    expect(response.status).toBe(307);
    expect(location(response)).toBe(destination);
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(i18n).not.toHaveBeenCalled();
  });

  it("renvoie aussi une session refusée", async () => {
    auth.getUser.mockResolvedValue(refused);

    expect(location(await proxy(request("/fr/dashboard", signedIn)))).toBe("/fr/connexion?next=%2Ffr%2Fdashboard");
  });

  it("laisse entrer une personne connectée : c'est la page qui juge du rôle", async () => {
    const response = await proxy(request("/fr/admin", signedIn));

    expect(response.status).toBe(200);
    expect(i18n).toHaveBeenCalledOnce();
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });

  it("ne déconnecte personne quand Supabase ne répond pas : la page tranchera", async () => {
    auth.getUser.mockResolvedValue({ data: { user: null }, error: new AuthRetryableFetchError("coupé", 0) });

    expect(location(await proxy(request("/fr/dashboard", signedIn)))).toBeNull();
    expect(i18n).toHaveBeenCalledOnce();
  });

  it.each([
    ["/fr/connexion", "/fr/dashboard"],
    ["/fr/inscription", "/fr/dashboard"],
    ["/en/login", "/en/dashboard"],
    ["/en/signup", "/en/dashboard"],
    ["/fr/connexion?next=%2Ffr%2Fplanter", "/fr/planter"],
    ["/fr/connexion?next=%2F%2Fevil.com", "/fr/dashboard"],
    ["/fr/connexion?next=https%3A%2F%2Fevil.com", "/fr/dashboard"],
    ["/fr/connexion?next=%2Ffr%2Finscription", "/fr/dashboard"],
  ])("renvoie une personne connectée de %s vers %s", async (path, destination) => {
    const response = await proxy(request(path, signedIn));

    expect(response.status).toBe(307);
    expect(location(response)).toBe(destination);
    expect(i18n).not.toHaveBeenCalled();
  });

  it.each(["/fr/connexion", "/fr/inscription", "/en/login"])("laisse un visiteur sur %s", async (path) => {
    expect(location(await proxy(request(path)))).toBeNull();
    expect(i18n).toHaveBeenCalledOnce();
  });

  it.each(["/fr/verification", "/fr/mot-de-passe-oublie", "/fr/reinitialiser-mot-de-passe"])(
    "laisse une personne connectée sur %s",
    async (path) => {
      expect(location(await proxy(request(path, signedIn)))).toBeNull();
    },
  );

  it("ne détourne pas une action serveur envoyée depuis la page de connexion", async () => {
    const post = new NextRequest(`${origin}/fr/connexion`, {
      method: "POST",
      headers: { cookie: `${sessionCookie}=jeton` },
    });

    expect(location(await proxy(post))).toBeNull();
  });

  it("laisse la page de connexion quand Supabase ne répond pas", async () => {
    auth.getUser.mockResolvedValue({ data: { user: null }, error: new AuthRetryableFetchError("coupé", 0) });

    expect(location(await proxy(request("/fr/connexion", signedIn)))).toBeNull();
  });

  it("confie une page publique à next-intl, avec la CSP des pages statiques", async () => {
    const response = await proxy(request("/fr/carte"));

    expect(i18n).toHaveBeenCalledOnce();
    expect(response.headers.get("content-security-policy")).toBe(contentSecurityPolicy());
    expect(response.headers.get("x-robots-tag")).toBeNull();
  });

  it("donne à une page privée une CSP à nonce, la même dans la requête et dans la réponse", async () => {
    let seen: string | null = null;
    i18n.mockImplementation((incoming: NextRequest) => {
      seen = incoming.headers.get("content-security-policy");
      return NextResponse.next();
    });

    const response = await proxy(request("/fr/dashboard", signedIn));

    const csp = response.headers.get("content-security-policy");
    expect(csp).toMatch(/'nonce-[\w+/=]+' 'strict-dynamic'/);
    expect(seen).toBe(csp);
  });

  it("change de nonce à chaque requête", async () => {
    const first = await proxy(request("/fr/dashboard", signedIn));
    const second = await proxy(request("/fr/dashboard", signedIn));

    expect(first.headers.get("content-security-policy")).not.toBe(second.headers.get("content-security-policy"));
  });

  it("renouvelle la session avant de passer la main à next-intl", async () => {
    renewing([{ name: sessionCookie, value: "nouveau", options: {} }]);
    let seen: string | undefined;
    i18n.mockImplementation((incoming: NextRequest) => {
      seen = incoming.cookies.get(sessionCookie)?.value;
      return NextResponse.next();
    });

    const response = await proxy(request("/fr/carte", signedIn));

    expect(seen).toBe("nouveau");
    expect(response.cookies.get(sessionCookie)?.value).toBe("nouveau");
  });

  it.each(["/api/plantations", "/_next/static/x.js", "/logos/logo.svg", "/manifest.json"])("ne s'applique pas à %s", (path) => {
    expect(new RegExp(`^${config.matcher}$`).test(path)).toBe(false);
  });

  it.each(["/", "/fr", "/fr/dashboard", "/en/plant", "/apiculture"])("s'applique à %s", (path) => {
    expect(new RegExp(`^${config.matcher}$`).test(path)).toBe(true);
  });
});

describe("contentSecurityPolicy", () => {
  const production = { supabaseUrl: "https://abc.supabase.co", dev: false };
  const directive = (csp: string, name: string) => csp.split("; ").find((part) => part.startsWith(`${name} `));

  it("une page statique accepte ses scripts en ligne, mais aucun script d'un autre site que Turnstile", () => {
    expect(directive(contentSecurityPolicy(production), "script-src")).toBe(
      "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com",
    );
  });

  it("une page privée n'accepte que les scripts qui portent son nonce", () => {
    expect(directive(contentSecurityPolicy({ ...production, nonce: "abc123" }), "script-src")).toBe(
      `script-src 'self' 'nonce-abc123' 'strict-dynamic' '${DATA_SAVER_BOOT_HASH}' https://challenges.cloudflare.com`,
    );
  });

  it.each([
    "default-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://abc.supabase.co https://tile.openstreetmap.org https://*.tile.openstreetmap.org",
    "font-src 'self'",
    "media-src 'self' blob: https://abc.supabase.co",
    "connect-src 'self' https://abc.supabase.co wss://abc.supabase.co",
    "frame-src https://challenges.cloudflare.com",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    // Aucun attribut d'événement ne s'exécute, même là où les scripts en ligne sont admis.
    "script-src-attr 'none'",
  ])("contient « %s »", (expected) => {
    expect(contentSecurityPolicy(production).split("; ")).toContain(expected);
  });

  it("en développement seulement, permet eval et la socket de rechargement", () => {
    const dev = contentSecurityPolicy({ ...production, dev: true });

    expect(directive(dev, "script-src")).toContain("'unsafe-eval'");
    expect(directive(dev, "connect-src")).toContain("ws:");
    expect(contentSecurityPolicy(production)).not.toContain("unsafe-eval");
  });

  it("le Supabase local est joint en http et en ws", () => {
    expect(directive(contentSecurityPolicy({ supabaseUrl: "http://127.0.0.1:57321", dev: false }), "connect-src")).toBe(
      "connect-src 'self' http://127.0.0.1:57321 ws://127.0.0.1:57321",
    );
  });

  it.each(["", "pas une url"])("sans adresse Supabase valable (%j), n'ouvre rien de plus", (supabaseUrl) => {
    expect(directive(contentSecurityPolicy({ supabaseUrl, dev: false }), "connect-src")).toBe("connect-src 'self'");
  });
});

describe("headerRules", () => {
  // Lues pendant le test : la CSP dépend de l'environnement, posé dans beforeEach.
  const of = (source: string) =>
    Object.fromEntries(
      (headerRules().find((rule) => rule.source === source)?.headers ?? []).map(({ key, value }) => [key, value]),
    );

  it("next.config.ts les applique", async () => {
    expect(await nextConfig.headers?.()).toEqual(headerRules());
  });

  it("toutes les réponses reçoivent les en-têtes de sécurité", () => {
    expect(of("/:path*")).toEqual({
      "Content-Security-Policy": contentSecurityPolicy(),
      "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Permissions-Policy": "geolocation=(self), camera=(self), microphone=(), payment=(), usb=(), browsing-topics=()",
      "Cross-Origin-Opener-Policy": "same-origin",
    });
  });

  it("les réponses d'API n'autorisent aucun contenu actif et ne s'indexent pas", () => {
    expect(of("/api/:path*")).toEqual({
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
      "X-Robots-Tag": "noindex, nofollow",
    });
  });

  it.each(["/:area(dashboard|admin)/:path*", "/:locale/:area(dashboard|admin)/:path*"])("%s ne s'indexe pas", (source) => {
    expect(of(source)).toEqual({ "X-Robots-Tag": "noindex, nofollow" });
  });

  describe("sélections de la galerie", () => {
    const rules = () => headerRules().filter((rule) => rule.source === "/:locale/:page(galerie|gallery)");

    it("ne s'indexent pas, mais leurs liens vers les profils sont suivis", () => {
      expect(galleryFilterParams).toEqual(["country", "continent", "tree", "q", "sort"]);
      expect(rules().map((rule) => rule.has)).toEqual(galleryFilterParams.map((key) => [{ type: "query", key }]));
      for (const rule of rules()) expect(rule.headers).toEqual([{ key: "X-Robots-Tag", value: "noindex, follow" }]);
    });

    it("ne touchent ni la galerie sans filtre ni ses pages numérotées, que les moteurs de recherche suivent", () => {
      // La règle ne vise que la galerie elle-même, et seulement quand un paramètre de filtre est présent.
      expect(headerRules().filter((rule) => /galerie|gallery/.test(rule.source))).toEqual(rules());
      expect(rules().every((rule) => (rule.has ?? []).length === 1)).toBe(true);
    });
  });

  it("les sélections de la marketplace ne s'indexent pas, la liste entière si", () => {
    const rules = headerRules().filter((rule) => rule.source === "/:locale/marketplace");

    expect(rules.map((rule) => rule.has)).toEqual(marketplaceFilterParams.map((key) => [{ type: "query", key }]));
    for (const rule of rules) expect(rule.headers).toEqual([{ key: "X-Robots-Tag", value: "noindex, follow" }]);
  });
});
