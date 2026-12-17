// @vitest-environment node
// Identité, rôles, gardes de pages et correspondance des URL privées.
import { AuthApiError, AuthRetryableFetchError, AuthSessionMissingError } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getCurrentUser } from "@/lib/auth/current-user";
import { requireRole, requireStaff, requireUser } from "@/lib/auth/guards";
import { guardPage } from "@/lib/auth/page-guard";
import { localizedPath, loginPath, matchPrivateArea } from "@/lib/auth/private-paths";

const getUser = vi.hoisted(() => vi.fn());
const answers = vi.hoisted(() => ({
  profile: { data: null as { status: string } | null, error: null as object | null },
  roles: { data: [] as { role: string }[] | null, error: null as object | null },
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabase: async () => ({
    auth: { getUser },
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => answers.profile,
          limit: async () => answers.roles,
        }),
      }),
      table,
    }),
  }),
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  },
}));

function signedIn(roles: string[], status = "active") {
  getUser.mockResolvedValue({ data: { user: { id: "awa", email: "awa@example.sn" } }, error: null });
  answers.profile = { data: { status }, error: null };
  answers.roles = { data: roles.map((role) => ({ role })), error: null };
}

function signedOut() {
  getUser.mockResolvedValue({ data: { user: null }, error: new AuthSessionMissingError() });
}

beforeEach(signedOut);
afterEach(() => getUser.mockReset());

describe("getCurrentUser", () => {
  it("rend null sans session", async () => {
    await expect(getCurrentUser()).resolves.toBeNull();
  });

  it("rend null pour un jeton refusé par Supabase Auth", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: new AuthApiError("invalide", 401, "bad_jwt") });

    await expect(getCurrentUser()).resolves.toBeNull();
  });

  it("rend null pour une erreur sans statut", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: { name: "AuthError", message: "?" } });

    await expect(getCurrentUser()).resolves.toBeNull();
  });

  it("rend l'identité, le statut et les rôles lus en base", async () => {
    signedIn(["user", "moderator"]);

    await expect(getCurrentUser()).resolves.toEqual({
      id: "awa",
      email: "awa@example.sn",
      status: "active",
      roles: ["user", "moderator"],
    });
  });

  it("accepte un compte sans adresse e-mail", async () => {
    signedIn(["user"]);
    getUser.mockResolvedValue({ data: { user: { id: "awa" } }, error: null });

    await expect(getCurrentUser()).resolves.toMatchObject({ email: null });
  });

  it("ne tient aucun compte des rôles que le jeton prétend porter", async () => {
    signedIn(["user"]);
    getUser.mockResolvedValue({
      data: { user: { id: "awa", app_metadata: { role: "superadmin" }, user_metadata: { roles: ["admin"] } } },
      error: null,
    });

    await expect(getCurrentUser()).resolves.toMatchObject({ roles: ["user"] });
  });

  it("rend null si le compte n'a plus de profil", async () => {
    signedIn(["user"]);
    answers.profile = { data: null, error: null };

    await expect(getCurrentUser()).resolves.toBeNull();
  });

  it.each([
    ["le réseau tombe", new AuthRetryableFetchError("coupé", 0)],
    ["Supabase Auth répond 500", new AuthApiError("panne", 500, "unexpected_failure")],
  ])("lève SERVICE_UNAVAILABLE quand %s, sans déconnecter", async (_name, error) => {
    getUser.mockResolvedValue({ data: { user: null }, error });

    await expect(getCurrentUser()).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("lève SERVICE_UNAVAILABLE quand le profil ne peut pas être lu", async () => {
    signedIn(["user"]);
    answers.profile = { data: null, error: { message: "boom" } };

    await expect(getCurrentUser()).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("lève SERVICE_UNAVAILABLE quand les rôles ne peuvent pas être lus", async () => {
    signedIn(["user"]);
    answers.roles = { data: null, error: { message: "boom" } };

    await expect(getCurrentUser()).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});

describe("gardes", () => {
  it.each([
    ["requireUser", () => requireUser()],
    ["requireRole", () => requireRole(["moderator"])],
    ["requireStaff", () => requireStaff()],
  ])("%s refuse un visiteur", async (_name, guard) => {
    await expect(guard()).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  });

  it.each([
    ["requireUser", () => requireUser()],
    ["requireRole", () => requireRole(["moderator"])],
    ["requireStaff", () => requireStaff()],
  ])("%s refuse un compte suspendu, même avec le bon rôle", async (_name, guard) => {
    signedIn(["moderator"], "suspended");

    await expect(guard()).rejects.toMatchObject({ code: "ACCOUNT_SUSPENDED" });
  });

  it("requireUser accepte un compte actif", async () => {
    signedIn(["user"]);

    await expect(requireUser()).resolves.toMatchObject({ id: "awa" });
  });

  it.each([
    [["user"], ["moderator"], false],
    [["user", "planter"], ["moderator", "admin"], false],
    [["admin"], ["moderator"], false],
    [["user", "moderator"], ["moderator"], true],
    [["admin"], ["moderator", "admin"], true],
    [["superadmin"], ["superadmin"], true],
  ] as const)("avec les rôles %j, requireRole(%j) passe : %s", async (held, required, passes) => {
    signedIn([...held]);

    if (passes) await expect(requireRole(required)).resolves.toMatchObject({ id: "awa" });
    else await expect(requireRole(required)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it.each(["moderator", "admin", "superadmin"])("requireStaff accepte %s", async (role) => {
    signedIn([role]);

    await expect(requireStaff()).resolves.toMatchObject({ roles: [role] });
  });

  it.each(["user", "planter", "seller"])("requireStaff refuse %s", async (role) => {
    signedIn([role]);

    await expect(requireStaff()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("guardPage", () => {
  it.each([
    ["/dashboard", "fr", "/fr/connexion?next=%2Ffr%2Fdashboard"],
    ["/admin", "en", "/en/login?next=%2Fen%2Fadmin"],
    ["/planter", "en", "/en/login?next=%2Fen%2Fplant"],
  ] as const)("renvoie un visiteur de %s (%s) vers %s", async (area, locale, destination) => {
    await expect(guardPage(area, locale)).rejects.toThrow(`NEXT_REDIRECT ${destination}`);
  });

  it.each(["/dashboard", "/planter"] as const)("ouvre %s à un compte ordinaire", async (area) => {
    signedIn(["user"]);

    await expect(guardPage(area, "fr")).resolves.toMatchObject({ id: "awa" });
  });

  it("cache /admin à un compte ordinaire", async () => {
    signedIn(["user", "planter"]);

    await expect(guardPage("/admin", "fr")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("ouvre /admin à la modération", async () => {
    signedIn(["user", "moderator"]);

    await expect(guardPage("/admin", "fr")).resolves.toMatchObject({ id: "awa" });
  });

  it.each(["/dashboard", "/admin", "/planter"] as const)("ferme %s à un compte suspendu", async (area) => {
    signedIn(["admin"], "suspended");

    await expect(guardPage(area, "fr")).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("ne transforme pas une panne en déconnexion", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: new AuthRetryableFetchError("coupé", 0) });

    await expect(guardPage("/dashboard", "fr")).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("laisse passer une erreur qui n'est pas la sienne", async () => {
    getUser.mockRejectedValue(new TypeError("inattendu"));

    await expect(guardPage("/dashboard", "fr")).rejects.toThrow(TypeError);
  });
});

describe("URL privées", () => {
  it.each([
    ["/fr/dashboard", "/dashboard", "fr"],
    ["/fr/dashboard/plantations/42", "/dashboard", "fr"],
    ["/en/dashboard/messages", "/dashboard", "en"],
    ["/fr/admin", "/admin", "fr"],
    ["/en/admin/utilisateurs", "/admin/utilisateurs", "en"],
    ["/en/admin/users/42", "/admin/utilisateurs", "en"],
    ["/fr/admin/plantations", "/admin", "fr"],
    ["/fr/planter", "/planter", "fr"],
    ["/en/plant", "/planter", "en"],
    ["/en/planter", "/planter", "en"],
    ["/en/plant/", "/planter", "en"],
    ["/EN/Plant", "/planter", "en"],
    ["/fr/%64ashboard", "/dashboard", "fr"],
    ["/fr//admin", "/admin", "fr"],
  ])("%s appartient à %s", (pathname, area, locale) => {
    expect(matchPrivateArea(pathname)).toEqual({ area, locale });
  });

  it.each([
    "/",
    "/fr",
    "/fr/carte",
    "/fr/planteurs",
    "/en/planet",
    "/fr/dashboard-public",
    "/fr/administration",
    "/dashboard",
    "/de/admin",
    "/fr/profil",
    "/fr/%E0%A4%A",
  ])("%s est public ou inconnu", (pathname) => {
    expect(matchPrivateArea(pathname)).toBeNull();
  });

  it.each([
    ["/", "fr", "/fr"],
    ["/planter", "fr", "/fr/planter"],
    ["/planter", "en", "/en/plant"],
    ["/contact", "en", "/en/contact"],
    ["/dashboard", "en", "/en/dashboard"],
    ["/planter", "ar", "/ar/planter"],
  ] as const)("localizedPath(%s, %s) donne %s", (internal, locale, expected) => {
    expect(localizedPath(internal, locale)).toBe(expected);
  });

  it.each([
    ["fr", "/fr/dashboard?onglet=plantations", "/fr/connexion?next=%2Ffr%2Fdashboard%3Fonglet%3Dplantations"],
    ["en", "/en/plant", "/en/login?next=%2Fen%2Fplant"],
    ["fr", "//evil.com", "/fr/connexion"],
    ["fr", "https://evil.com", "/fr/connexion"],
  ] as const)("loginPath(%s, %s) donne %s", (locale, next, expected) => {
    expect(loginPath(locale, next)).toBe(expected);
  });
});
