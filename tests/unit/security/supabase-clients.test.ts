// @vitest-environment node
// Chaque client Supabase reçoit la bonne clé et les bons réglages.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createAdminSupabase } from "@/lib/supabase/admin";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import { authCookieOptions, isAuthCookie } from "@/lib/supabase/cookie-options";
import { createPublicSupabase } from "@/lib/supabase/public";
import { createRealtime } from "@/lib/supabase/realtime";
import { createServerSupabase } from "@/lib/supabase/server";

const createClient = vi.hoisted(() => vi.fn(() => ({})));
const createServerClient = vi.hoisted(() => vi.fn<(...args: unknown[]) => object>(() => ({})));
const createBrowserClient = vi.hoisted(() => vi.fn(() => ({})));
const store = vi.hoisted(() => ({ getAll: vi.fn(), set: vi.fn() }));
const RealtimeClient = vi.hoisted(() => vi.fn<(address: string, options: { accessToken: () => Promise<string> }) => void>(function () {}));

vi.mock("@supabase/supabase-js", () => ({ createClient }));
vi.mock("@supabase/realtime-js", () => ({ RealtimeClient }));
vi.mock("@supabase/ssr", () => ({ createServerClient, createBrowserClient }));
vi.mock("next/headers", () => ({ cookies: async () => store }));

const url = "http://127.0.0.1:57321";
const stateless = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", url);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "cle-anonyme");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "cle-service");
  vi.stubEnv("IP_HASH_SALT", "sel-de-test-unitaire");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  store.set.mockReset();
});

it("le client navigateur utilise la clé anonyme", () => {
  createBrowserSupabase();

  expect(createBrowserClient).toHaveBeenCalledWith(url, "cle-anonyme");
});

it("le temps réel s'ouvre seul, en WebSocket, avec la clé anonyme et sans session", async () => {
  createRealtime();

  expect(RealtimeClient).toHaveBeenCalledWith("ws://127.0.0.1:57321/realtime/v1", {
    params: { apikey: "cle-anonyme" },
    accessToken: expect.any(Function),
  });
  expect(await RealtimeClient.mock.calls[0]![1].accessToken()).toBe("cle-anonyme");
});

it("le client public utilise la clé anonyme, sans session ni cookies", () => {
  createPublicSupabase();

  expect(createClient).toHaveBeenCalledWith(url, "cle-anonyme", stateless);
});

it("le client admin utilise la clé Service Role, sans session", () => {
  createAdminSupabase();

  expect(createClient).toHaveBeenCalledWith(url, "cle-service", stateless);
});

describe("client serveur", () => {
  type Options = {
    cookieOptions: object;
    cookies: {
      getAll: () => unknown;
      setAll: (list: { name: string; value: string; options: object }[]) => void;
    };
  };

  async function options(): Promise<Options> {
    await createServerSupabase();
    expect(createServerClient).toHaveBeenCalledWith(url, "cle-anonyme", expect.any(Object));
    return createServerClient.mock.calls.at(-1)![2] as Options;
  }

  it("lit la session dans les cookies de la requête", async () => {
    store.getAll.mockReturnValue([{ name: "sb-x-auth-token", value: "v" }]);

    expect((await options()).cookies.getAll()).toEqual([{ name: "sb-x-auth-token", value: "v" }]);
  });

  it("pose ses cookies en HttpOnly et SameSite=Lax, quoi que la bibliothèque propose", async () => {
    (await options()).cookies.setAll([
      { name: "sb-x-auth-token", value: "v", options: { httpOnly: false, sameSite: "none", maxAge: 60 } },
    ]);

    expect(store.set).toHaveBeenCalledWith("sb-x-auth-token", "v", {
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      path: "/",
      maxAge: 60,
    });
  });

  it("ne casse pas dans un composant serveur, où les cookies sont en lecture seule", async () => {
    store.set.mockImplementation(() => {
      throw new Error("Cookies can only be modified in a Server Action or Route Handler");
    });
    const { cookies } = await options();

    expect(() => cookies.setAll([{ name: "sb-x-auth-token", value: "v", options: {} }])).not.toThrow();
  });
});

describe("cookies de session", () => {
  it.each([
    ["production", true],
    ["development", false],
  ])("en %s, Secure vaut %s", (environment, secure) => {
    vi.stubEnv("NODE_ENV", environment);

    expect(authCookieOptions()).toEqual({ httpOnly: true, secure, sameSite: "lax", path: "/" });
  });

  it.each(["sb-127-auth-token", "sb-abcdef-auth-token.0", "sb-abcdef-auth-token.12"])("%s en est un", (name) => {
    expect(isAuthCookie(name)).toBe(true);
  });

  it.each(["NEXT_LOCALE", "sb-abcdef-auth-token-code-verifier", "auth-token", "sb--auth-token"])(
    "%s n'en est pas un",
    (name) => {
      expect(isAuthCookie(name)).toBe(false);
    },
  );
});
