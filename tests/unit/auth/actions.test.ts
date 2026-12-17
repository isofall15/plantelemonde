// @vitest-environment node
// Les actions serveur : ce qu'elles appellent, les cookies qu'elles posent, et où elles envoient.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  changePasswordAction,
  logInAction,
  logOutAction,
  logOutEverywhereAction,
  requestPasswordResetAction,
  resendCodeAction,
  resetPasswordAction,
  signUpAction,
  verifyCodeAction,
} from "@/services/auth/actions";

const mocks = vi.hoisted(() => ({
  requestHeaders: new Headers(),
  cookies: { set: vi.fn(), get: vi.fn(), delete: vi.fn() },
  rateLimit: vi.fn(),
  requireUser: vi.fn(),
  registerAccount: vi.fn(),
  confirmSignup: vi.fn(),
  resendSignupCode: vi.fn(),
  logIn: vi.fn(),
  requestPasswordReset: vi.fn(),
  resetPassword: vi.fn(),
  changePassword: vi.fn(),
  openBrowserSession: vi.fn(),
  closeBrowserSession: vi.fn(),
  closeEverySession: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: async () => mocks.requestHeaders,
  cookies: async () => mocks.cookies,
}));
vi.mock("next/navigation", () => ({ unstable_rethrow: () => {} }));
vi.mock("@/lib/security/rate-limit", () => ({ enforceRateLimit: mocks.rateLimit }));
vi.mock("@/lib/auth/guards", () => ({ requireUser: mocks.requireUser, requireRole: vi.fn() }));
vi.mock("@/lib/security/audit", () => ({ recordAudit: vi.fn() }));
vi.mock("@/services/auth/signup", () => ({ registerAccount: mocks.registerAccount }));
vi.mock("@/services/auth/verification", () => ({
  confirmSignup: mocks.confirmSignup,
  resendSignupCode: mocks.resendSignupCode,
}));
vi.mock("@/services/auth/login", () => ({ logIn: mocks.logIn }));
vi.mock("@/services/auth/password", () => ({
  requestPasswordReset: mocks.requestPasswordReset,
  resetPassword: mocks.resetPassword,
  changePassword: mocks.changePassword,
}));
vi.mock("@/services/auth/session", () => ({
  openBrowserSession: mocks.openBrowserSession,
  closeBrowserSession: mocks.closeBrowserSession,
  closeEverySession: mocks.closeEverySession,
}));

const email = "awa@exemple.sn";
const tokens = { access_token: "acces", refresh_token: "renouvellement" };
const signUpValues = {
  lastName: "Diatta",
  firstName: "Awa",
  email,
  password: "Baobab2026",
  confirmPassword: "Baobab2026",
  locale: "fr",
  captchaToken: "jeton",
};

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
  mocks.requestHeaders = new Headers({ origin: "http://localhost:3000", host: "localhost:3000" });
  mocks.registerAccount.mockResolvedValue({ proof: "preuve" });
  mocks.confirmSignup.mockResolvedValue({ status: "signed_in", tokens });
  mocks.logIn.mockResolvedValue({ status: "signed_in", tokens });
  mocks.changePassword.mockResolvedValue(tokens);
  mocks.requireUser.mockResolvedValue({ id: "awa", email, status: "active", roles: ["user"] });
  mocks.cookies.get.mockReturnValue({ value: "preuve" });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

const redirect = (url: string) => ({ ok: true, data: { redirectTo: url } });

describe("inscription", () => {
  it("dépose la preuve et envoie vers la saisie du code", async () => {
    await expect(signUpAction(signUpValues)).resolves.toEqual(redirect("/fr/verification?email=awa%40exemple.sn"));
    expect(mocks.cookies.set).toHaveBeenCalledWith("ptm_signup", "preuve", expect.objectContaining({ httpOnly: true }));
    expect(mocks.openBrowserSession).not.toHaveBeenCalled();
  });

  it("garde une destination sûre, et lâche les autres", async () => {
    await expect(signUpAction({ ...signUpValues, next: "/fr/planter" })).resolves.toEqual(
      redirect("/fr/verification?email=awa%40exemple.sn&next=%2Ffr%2Fplanter"),
    );
    await expect(signUpAction({ ...signUpValues, next: "//evil.com" })).resolves.toEqual(
      redirect("/fr/verification?email=awa%40exemple.sn"),
    );
  });

  it("revalide au serveur : une saisie invalide n'atteint pas le service", async () => {
    await expect(signUpAction({ ...signUpValues, password: "court", confirmPassword: "court" })).resolves.toMatchObject({
      ok: false,
      error: { code: "VALIDATION_FAILED", fields: ["password"] },
    });
    expect(mocks.registerAccount).not.toHaveBeenCalled();
  });
});

describe("vérification du code", () => {
  const values = { email, code: "123456", locale: "fr" };

  it("lit la preuve du navigateur, ouvre la session, efface la preuve et va à l'espace personnel", async () => {
    await expect(verifyCodeAction(values)).resolves.toEqual(redirect("/fr/dashboard"));
    expect(mocks.confirmSignup).toHaveBeenCalledWith(expect.objectContaining({ email, code: "123456" }), "preuve", expect.any(Headers));
    expect(mocks.openBrowserSession).toHaveBeenCalledWith(tokens);
    expect(mocks.cookies.delete).toHaveBeenCalledWith("ptm_signup");
  });

  it.each([
    ["/fr/planter", "/fr/planter"],
    ["https://evil.com", "/fr/dashboard"],
  ])("next = %s mène à %s", async (next, destination) => {
    await expect(verifyCodeAction({ ...values, next })).resolves.toEqual(redirect(destination));
  });

  it("mot de passe à rechoisir : aucune session, direction « mot de passe oublié »", async () => {
    mocks.confirmSignup.mockResolvedValue({ status: "choose_password" });

    await expect(verifyCodeAction(values)).resolves.toEqual(
      redirect("/fr/mot-de-passe-oublie?email=awa%40exemple.sn&etat=adresse-confirmee"),
    );
    expect(mocks.openBrowserSession).not.toHaveBeenCalled();
  });

  it("renvoyer le code ne redirige pas", async () => {
    await expect(resendCodeAction({ email })).resolves.toEqual({ ok: true, data: null });
    expect(mocks.resendSignupCode).toHaveBeenCalledWith(email);
  });
});

describe("connexion", () => {
  const values = { email, password: "Baobab2026", locale: "en" };

  it.each([
    [undefined, "/en/dashboard"],
    ["/en/plant", "/en/plant"],
    ["//evil.com", "/en/dashboard"],
  ])("ouvre la session ; next = %s mène à %s", async (next, destination) => {
    await expect(logInAction({ ...values, next })).resolves.toEqual(redirect(destination));
    expect(mocks.openBrowserSession).toHaveBeenCalledWith(tokens);
  });

  it("adresse jamais confirmée : preuve déposée, aucune session, direction la saisie du code", async () => {
    mocks.logIn.mockResolvedValue({ status: "unconfirmed", proof: "nouvelle" });

    await expect(logInAction(values)).resolves.toEqual(redirect("/en/verification?email=awa%40exemple.sn"));
    expect(mocks.cookies.set).toHaveBeenCalledWith("ptm_signup", "nouvelle", expect.any(Object));
    expect(mocks.openBrowserSession).not.toHaveBeenCalled();
  });
});

describe("déconnexion", () => {
  it.each([
    ["fr", "/fr"],
    ["en", "/en"],
  ])("ferme la session et ramène à l'accueil (%s)", async (locale, home) => {
    await expect(logOutAction({ locale })).resolves.toEqual(redirect(home));
    expect(mocks.closeBrowserSession).toHaveBeenCalledOnce();
  });
});

describe("déconnexion de tous les appareils", () => {
  it.each([
    ["fr", "/fr/connexion?etat=deconnecte-partout"],
    ["en", "/en/login?etat=deconnecte-partout"],
  ])("ferme toutes les sessions et envoie se reconnecter (%s)", async (locale, destination) => {
    await expect(logOutEverywhereAction({ locale })).resolves.toEqual(redirect(destination));
    expect(mocks.closeEverySession).toHaveBeenCalledOnce();
  });
});

describe("mot de passe", () => {
  it("oublié : envoie vers la saisie du code", async () => {
    await expect(requestPasswordResetAction({ email, locale: "fr", captchaToken: "jeton" })).resolves.toEqual(
      redirect("/fr/reinitialiser-mot-de-passe?email=awa%40exemple.sn"),
    );
  });

  it("réinitialisé : ferme la session de ce navigateur et envoie se reconnecter", async () => {
    await expect(
      resetPasswordAction({ email, code: "123456", password: "Fromager2026", confirmPassword: "Fromager2026", locale: "fr" }),
    ).resolves.toEqual(redirect("/fr/connexion?etat=mot-de-passe-change"));
    expect(mocks.closeBrowserSession).toHaveBeenCalledOnce();
  });

  it("modifié : remplace la session de ce navigateur par celle qui reste", async () => {
    const values = { currentPassword: "Baobab2026", password: "Fromager2026", confirmPassword: "Fromager2026" };

    await expect(changePasswordAction(values)).resolves.toEqual({ ok: true, data: null });
    expect(mocks.changePassword).toHaveBeenCalledWith(expect.objectContaining({ id: "awa" }), values, expect.any(Headers));
    expect(mocks.openBrowserSession).toHaveBeenCalledWith(tokens);
  });
});

describe("garde commune", () => {
  it.each([
    ["signUp", () => signUpAction(signUpValues)],
    ["verifyCode", () => verifyCodeAction({ email, code: "123456", locale: "fr" })],
    ["resendCode", () => resendCodeAction({ email })],
    ["logIn", () => logInAction({ email, password: "x", locale: "fr" })],
    ["logOut", () => logOutAction({ locale: "fr" })],
    ["logOutEverywhere", () => logOutEverywhereAction({ locale: "fr" })],
    ["requestPasswordReset", () => requestPasswordResetAction({ email, locale: "fr" })],
    ["resetPassword", () => resetPasswordAction({})],
    ["changePassword", () => changePasswordAction({})],
  ])("%s refuse un appel venu d'un autre site", async (_name, call) => {
    mocks.requestHeaders = new Headers({ origin: "https://evil.com", host: "localhost:3000" });

    await expect(call()).resolves.toMatchObject({ ok: false, error: { code: "INVALID_ORIGIN" } });
  });
});
