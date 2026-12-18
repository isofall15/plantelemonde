// @vitest-environment node
// Les services d'authentification avec un Supabase simulé : chaque réponse possible de Supabase
// Auth donne la bonne réponse de l'application. Le comportement réel est dans tests/integration.
import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CurrentUser } from "@/lib/auth/current-user";
import { proofDigest } from "@/lib/auth/signup-proof";
import {
  assertActive,
  attachProof,
  discardPendingSignup,
  findPendingSignup,
} from "@/services/auth/accounts";
import { authFailure, isRefusedCode, isUnreachable } from "@/services/auth/clients";
import { assertHuman, emailLimits, enforceEmailLimit, isCaptchaDue } from "@/services/auth/limits";
import { logIn } from "@/services/auth/login";
import { changePassword, requestPasswordReset, resetPassword } from "@/services/auth/password";
import {
  closeBrowserSession,
  closeEverySession,
  openBrowserSession,
  readAccountSummary,
} from "@/services/auth/session";
import { registerAccount } from "@/services/auth/signup";
import { confirmSignup, resendSignupCode } from "@/services/auth/verification";

const mocks = vi.hoisted(() => {
  const authMethods = () => ({
    signUp: vi.fn(),
    signInWithPassword: vi.fn(),
    resend: vi.fn(),
    resetPasswordForEmail: vi.fn(),
    verifyOtp: vi.fn(),
    updateUser: vi.fn(),
    signOut: vi.fn(),
    setSession: vi.fn(),
  });
  return {
    privileged: {
      ...authMethods(),
      admin: { signOut: vi.fn(), deleteUser: vi.fn(), updateUserById: vi.fn() },
    },
    anonymous: authMethods(),
    server: { auth: authMethods(), profile: vi.fn() },
    adminProfile: vi.fn(),
    rpc: vi.fn(),
    consume: vi.fn(),
    turnstile: vi.fn(),
    audit: vi.fn(),
    log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    cookies: { set: vi.fn(), delete: vi.fn(), getAll: vi.fn() },
    currentUser: vi.fn(),
  };
});

vi.mock("@/lib/supabase/admin", () => ({
  createAdminSupabase: () => ({
    auth: mocks.privileged,
    rpc: mocks.rpc,
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.adminProfile }) }) }),
  }),
}));
vi.mock("@/lib/supabase/public", () => ({
  createPublicSupabase: () => ({ auth: mocks.anonymous }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabase: async () => ({
    auth: mocks.server.auth,
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.server.profile }) }) }),
  }),
}));
vi.mock("@/services/security/rate-limit-store", () => ({ consumeRateLimit: mocks.consume }));
vi.mock("@/lib/security/turnstile", () => ({ verifyTurnstile: mocks.turnstile }));
vi.mock("@/lib/security/audit", () => ({ recordAudit: mocks.audit }));
vi.mock("@/lib/security/logger", () => ({ logger: mocks.log }));
vi.mock("@/lib/auth/current-user", () => ({ getCurrentUser: mocks.currentUser }));
vi.mock("next/headers", () => ({ cookies: async () => mocks.cookies }));

const headers = new Headers();
const email = "awa@exemple.sn";
const session = { access_token: "acces", refresh_token: "renouvellement" };
const tokens = { access_token: "acces", refresh_token: "renouvellement" };

const apiError = (code: string, status = 400) => new AuthApiError(code, status, code);
const offline = () => new AuthRetryableFetchError("coupé", 0);
const ok = { error: null };
const refusal = (error: Error) => ({ data: { user: null, session: null }, error });

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:57321");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "cle-anonyme");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "cle-serveur");
  vi.stubEnv("IP_HASH_SALT", "sel-des-tests-unitaires");

  mocks.consume.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 });
  mocks.turnstile.mockResolvedValue("valid");
  mocks.adminProfile.mockResolvedValue({ data: { status: "active" }, error: null });
  mocks.rpc.mockResolvedValue({ data: null, error: null });
  mocks.privileged.admin.signOut.mockResolvedValue(ok);
  mocks.privileged.admin.deleteUser.mockResolvedValue(ok);
  mocks.privileged.admin.updateUserById.mockResolvedValue(ok);
  mocks.privileged.signUp.mockResolvedValue(ok);
  mocks.privileged.resend.mockResolvedValue(ok);
  mocks.privileged.resetPasswordForEmail.mockResolvedValue(ok);
  mocks.privileged.updateUser.mockResolvedValue(ok);
  mocks.privileged.signOut.mockResolvedValue(ok);
  mocks.privileged.signInWithPassword.mockResolvedValue({ data: { user: { id: "awa" }, session }, error: null });
  mocks.anonymous.verifyOtp.mockResolvedValue({ data: { user: { id: "awa", user_metadata: {} }, session }, error: null });
  mocks.anonymous.updateUser.mockResolvedValue(ok);
  mocks.anonymous.signOut.mockResolvedValue(ok);
  mocks.server.auth.setSession.mockResolvedValue(ok);
  mocks.server.auth.signOut.mockResolvedValue(ok);
  mocks.cookies.getAll.mockReturnValue([]);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe("erreurs de Supabase Auth", () => {
  it.each([
    [apiError("over_request_rate_limit", 429), "RATE_LIMITED"],
    [apiError("over_email_send_rate_limit", 429), "RATE_LIMITED"],
    [offline(), "SERVICE_UNAVAILABLE"],
    [apiError("unexpected_failure", 500), "SERVICE_UNAVAILABLE"],
    [apiError("signup_disabled", 422), "INTERNAL"],
  ])("%s devient %s", (error, code) => {
    expect(authFailure(error).code).toBe(code);
  });

  it("une erreur sans statut n'est pas prise pour une panne", () => {
    expect(isUnreachable({ name: "AuthError", message: "?" } as never)).toBe(false);
  });

  it.each([
    ["otp_expired", true],
    ["validation_failed", true],
    ["unexpected_failure", false],
  ])("%s est un code refusé : %s", (code, expected) => {
    expect(isRefusedCode(apiError(code))).toBe(expected);
  });
});

describe("limites et captcha", () => {
  it.each(Object.keys(emailLimits) as (keyof typeof emailLimits)[])("%s compte par adresse, sans l'écrire en clair", async (scope) => {
    await enforceEmailLimit(scope, email);

    expect(mocks.consume).toHaveBeenCalledWith(
      expect.stringMatching(new RegExp(`^auth\\.${scope}\\|email:[0-9a-f]{64}$`)),
      emailLimits[scope],
    );
  });

  it("deux adresses ont deux compteurs, une même adresse un seul", async () => {
    await enforceEmailLimit("logIn", email);
    await enforceEmailLimit("logIn", email);
    await enforceEmailLimit("logIn", "moussa@exemple.sn");

    const keys = mocks.consume.mock.calls.map(([key]) => key as string);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it("au-delà, lève RATE_LIMITED avec le délai", async () => {
    mocks.consume.mockResolvedValue({ allowed: false, retryAfterSeconds: 840 });

    await expect(enforceEmailLimit("logIn", email)).rejects.toMatchObject({ code: "RATE_LIMITED", retryAfterSeconds: 840 });
  });

  it.each([
    [true, true, false],
    [false, true, true],
    [true, false, true],
    [false, false, true],
  ])("compteur d'adresse permis : %s, compteur d'IP permis : %s, captcha dû : %s", async (byEmail, byIp, due) => {
    mocks.consume.mockImplementation(async (key: string) => ({
      allowed: key.includes("|email:") ? byEmail : byIp,
      retryAfterSeconds: 0,
    }));

    await expect(isCaptchaDue(email, headers)).resolves.toBe(due);
  });

  it("un jeton valide passe", async () => {
    await expect(assertHuman("jeton", headers)).resolves.toBeUndefined();
  });

  it.each([
    ["invalid", "CAPTCHA_REQUIRED"],
    ["unavailable", "SERVICE_UNAVAILABLE"],
  ])("Turnstile « %s » lève %s", async (result, code) => {
    mocks.turnstile.mockResolvedValue(result);

    await expect(assertHuman("jeton", headers)).rejects.toMatchObject({ code });
  });
});

describe("comptes", () => {
  it("assertActive laisse passer un compte actif, sans rien révoquer", async () => {
    await expect(assertActive("awa", "acces")).resolves.toBeUndefined();
    expect(mocks.privileged.admin.signOut).not.toHaveBeenCalled();
  });

  it.each([
    ["suspendu", { status: "suspended" }],
    ["sans profil", null],
  ])("assertActive révoque les sessions d'un compte %s", async (_name, data) => {
    mocks.adminProfile.mockResolvedValue({ data, error: null });

    await expect(assertActive("awa", "acces")).rejects.toMatchObject({ code: "ACCOUNT_SUSPENDED" });
    expect(mocks.privileged.admin.signOut).toHaveBeenCalledWith("acces", "global");
  });

  it("assertActive refuse quand même si la révocation échoue, et le note", async () => {
    mocks.adminProfile.mockResolvedValue({ data: { status: "suspended" }, error: null });
    mocks.privileged.admin.signOut.mockResolvedValue({ error: offline() });

    await expect(assertActive("awa", "acces")).rejects.toMatchObject({ code: "ACCOUNT_SUSPENDED" });
    expect(mocks.log.warn).toHaveBeenCalledWith("auth.suspended_revoke_failed", expect.objectContaining({ userId: "awa" }));
  });

  it("assertActive ne devine pas quand le profil est illisible", async () => {
    mocks.adminProfile.mockResolvedValue({ data: null, error: { message: "panne" } });

    await expect(assertActive("awa", "acces")).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it.each([
    ["awa", "awa"],
    ["", null],
    [null, null],
  ])("findPendingSignup rend %j en %j", async (data, expected) => {
    mocks.rpc.mockResolvedValue({ data, error: null });

    await expect(findPendingSignup(email)).resolves.toBe(expected);
    expect(mocks.rpc).toHaveBeenCalledWith("pending_signup_id", { p_email: email });
  });

  it("findPendingSignup signale une panne", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "panne" } });

    await expect(findPendingSignup(email)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("discardPendingSignup accepte que le compte ait déjà disparu", async () => {
    mocks.privileged.admin.deleteUser.mockResolvedValue({ error: apiError("user_not_found", 404) });

    await expect(discardPendingSignup("awa")).resolves.toBeUndefined();
  });

  it("discardPendingSignup signale une autre erreur", async () => {
    mocks.privileged.admin.deleteUser.mockResolvedValue({ error: offline() });

    await expect(discardPendingSignup("awa")).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("attachProof n'écrit que l'empreinte", async () => {
    await attachProof("awa", "empreinte");

    expect(mocks.privileged.admin.updateUserById).toHaveBeenCalledWith("awa", { user_metadata: { signup_proof: "empreinte" } });
  });

  it("attachProof signale une erreur", async () => {
    mocks.privileged.admin.updateUserById.mockResolvedValue({ error: offline() });

    await expect(attachProof("awa", "empreinte")).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});

describe("registerAccount", () => {
  const input = {
    lastName: "Diatta",
    firstName: "Awa",
    email,
    password: "Baobab2026",
    confirmPassword: "Baobab2026",
    locale: "fr" as const,
    captchaToken: "jeton",
  };

  it("envoie le nom, le prénom et l'empreinte de la preuve, rien d'autre", async () => {
    const { proof } = await registerAccount(input, headers);

    expect(mocks.privileged.signUp).toHaveBeenCalledWith({
      email,
      password: "Baobab2026",
      options: { data: { first_name: "Awa", last_name: "Diatta", signup_proof: proofDigest(proof) } },
    });
  });

  it("ajoute le pays détecté derrière Vercel", async () => {
    vi.stubEnv("VERCEL", "1");

    await registerAccount(input, new Headers({ "x-vercel-ip-country": "SN" }));

    expect(mocks.privileged.signUp).toHaveBeenCalledWith(
      expect.objectContaining({ options: { data: expect.objectContaining({ country_code: "SN" }) } }),
    );
  });

  it("vérifie Turnstile avant de toucher au compteur de l'adresse", async () => {
    mocks.turnstile.mockResolvedValue("invalid");

    await expect(registerAccount(input, headers)).rejects.toMatchObject({ code: "CAPTCHA_REQUIRED" });
    expect(mocks.consume).not.toHaveBeenCalled();
    expect(mocks.privileged.signUp).not.toHaveBeenCalled();
  });

  it("s'arrête à la limite de l'adresse", async () => {
    mocks.consume.mockResolvedValue({ allowed: false, retryAfterSeconds: 60 });

    await expect(registerAccount(input, headers)).rejects.toMatchObject({ code: "RATE_LIMITED" });
    expect(mocks.privileged.signUp).not.toHaveBeenCalled();
  });

  it("remplace une inscription jamais confirmée, avant d'en créer une", async () => {
    mocks.rpc.mockResolvedValue({ data: "ancien", error: null });

    await registerAccount(input, headers);

    expect(mocks.privileged.admin.deleteUser).toHaveBeenCalledWith("ancien");
    expect(mocks.privileged.admin.deleteUser.mock.invocationCallOrder[0]!).toBeLessThan(
      mocks.privileged.signUp.mock.invocationCallOrder[0]!,
    );
  });

  it("ne supprime rien quand aucune inscription n'attend", async () => {
    await registerAccount(input, headers);

    expect(mocks.privileged.admin.deleteUser).not.toHaveBeenCalled();
  });

  it.each(["user_already_exists", "email_exists"])("%s : même réponse qu'une inscription réussie", async (code) => {
    mocks.privileged.signUp.mockResolvedValue({ error: apiError(code, 422) });

    await expect(registerAccount(input, headers)).resolves.toEqual({ proof: expect.stringMatching(/^[\w-]{43}$/) });
  });

  it.each([
    ["weak_password", "password"],
    ["email_address_invalid", "email"],
  ])("%s désigne le champ %s", async (code, field) => {
    mocks.privileged.signUp.mockResolvedValue({ error: apiError(code, 422) });

    await expect(registerAccount(input, headers)).rejects.toMatchObject({ code: "VALIDATION_FAILED", fields: [field] });
  });

  it.each([
    [offline(), "SERVICE_UNAVAILABLE"],
    [apiError("over_email_send_rate_limit", 429), "RATE_LIMITED"],
    [{ name: "AuthError", message: "sans code", status: 422 }, "INTERNAL"],
  ])("%s devient %s", async (error, code) => {
    mocks.privileged.signUp.mockResolvedValue({ error });

    await expect(registerAccount(input, headers)).rejects.toMatchObject({ code });
  });
});

describe("logIn", () => {
  const input = { email, password: "Baobab2026", locale: "fr" as const };

  it("rend les deux jetons d'un compte actif, rien de plus", async () => {
    mocks.privileged.signInWithPassword.mockResolvedValue({
      data: { user: { id: "awa" }, session: { ...session, user: { id: "awa" }, expires_in: 3600 } },
      error: null,
    });

    await expect(logIn(input, headers)).resolves.toEqual({ status: "signed_in", tokens });
  });

  it("ne demande pas de captcha aux premiers essais", async () => {
    await logIn(input, headers);

    expect(mocks.turnstile).not.toHaveBeenCalled();
  });

  it("le demande au-delà, avant de regarder le mot de passe", async () => {
    mocks.consume.mockImplementation(async (key: string) => ({ allowed: !key.includes("captcha"), retryAfterSeconds: 0 }));
    mocks.turnstile.mockResolvedValue("invalid");

    await expect(logIn(input, headers)).rejects.toMatchObject({ code: "CAPTCHA_REQUIRED" });
    expect(mocks.privileged.signInWithPassword).not.toHaveBeenCalled();
  });

  it("s'arrête à la limite de l'adresse, avant de regarder le mot de passe", async () => {
    mocks.consume.mockResolvedValue({ allowed: false, retryAfterSeconds: 900 });

    await expect(logIn(input, headers)).rejects.toMatchObject({ code: "RATE_LIMITED", retryAfterSeconds: 900 });
    expect(mocks.privileged.signInWithPassword).not.toHaveBeenCalled();
  });

  it("un compte suspendu ne reçoit pas de jetons", async () => {
    mocks.adminProfile.mockResolvedValue({ data: { status: "suspended" }, error: null });

    await expect(logIn(input, headers)).rejects.toMatchObject({ code: "ACCOUNT_SUSPENDED" });
  });

  it.each([
    ["invalid_credentials", "INVALID_CREDENTIALS"],
    ["user_banned", "ACCOUNT_SUSPENDED"],
    ["provider_disabled", "INTERNAL"],
  ])("%s devient %s", async (supabaseCode, code) => {
    mocks.privileged.signInWithPassword.mockResolvedValue(refusal(apiError(supabaseCode)));

    await expect(logIn(input, headers)).rejects.toMatchObject({ code });
  });

  describe("adresse jamais confirmée", () => {
    beforeEach(() => {
      mocks.privileged.signInWithPassword.mockResolvedValue(refusal(apiError("email_not_confirmed")));
      mocks.rpc.mockResolvedValue({ data: "awa", error: null });
    });

    it("rattache une nouvelle preuve au compte et fait partir un code", async () => {
      const result = await logIn(input, headers);

      expect(result).toEqual({ status: "unconfirmed", proof: expect.any(String) });
      const proof = result.status === "unconfirmed" ? result.proof : "";
      expect(mocks.privileged.admin.updateUserById).toHaveBeenCalledWith("awa", { user_metadata: { signup_proof: proofDigest(proof) } });
      expect(mocks.privileged.resend).toHaveBeenCalledWith({ type: "signup", email });
    });

    it("sans inscription en attente, ne rattache rien", async () => {
      mocks.rpc.mockResolvedValue({ data: null, error: null });

      await logIn(input, headers);

      expect(mocks.privileged.admin.updateUserById).not.toHaveBeenCalled();
    });

    it("un code parti il y a un instant ne bloque pas", async () => {
      mocks.privileged.resend.mockResolvedValue({ error: apiError("over_email_send_rate_limit", 429) });

      await expect(logIn(input, headers)).resolves.toMatchObject({ status: "unconfirmed" });
      expect(mocks.log.info).toHaveBeenCalledWith("auth.resend_throttled");
    });

    it("une panne d'envoi est signalée", async () => {
      mocks.privileged.resend.mockResolvedValue({ error: offline() });

      await expect(logIn(input, headers)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    });
  });
});

describe("confirmSignup", () => {
  const input = { email, code: "123456" };
  const withDigest = (digest: unknown) =>
    mocks.anonymous.verifyOtp.mockResolvedValue({
      data: { user: { id: "awa", user_metadata: { signup_proof: digest } }, session },
      error: null,
    });

  it("vérifie le code avec la clé anonyme", async () => {
    await confirmSignup(input, undefined, headers);

    expect(mocks.anonymous.verifyOtp).toHaveBeenCalledWith({ type: "signup", email, token: "123456" });
  });

  it("avec la preuve du navigateur, ouvre la session et l'écrit au journal", async () => {
    withDigest(proofDigest("ma-preuve"));

    await expect(confirmSignup(input, "ma-preuve", headers)).resolves.toEqual({ status: "signed_in", tokens });
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "auth.signup.confirmed", actorId: "awa" }));
    expect(mocks.privileged.admin.updateUserById).not.toHaveBeenCalled();
  });

  it("un compte sans empreinte (créé par l'équipe) ouvre sa session", async () => {
    await expect(confirmSignup(input, undefined, headers)).resolves.toMatchObject({ status: "signed_in" });
  });

  it.each([
    ["absente", undefined],
    ["d'une autre inscription", "autre-preuve"],
  ])("preuve %s : le mot de passe est remplacé, les sessions fermées, aucun jeton rendu", async (_name, proof) => {
    withDigest(proofDigest("ma-preuve"));

    await expect(confirmSignup(input, proof, headers)).resolves.toEqual({ status: "choose_password" });
    expect(mocks.privileged.admin.updateUserById).toHaveBeenCalledWith("awa", { password: expect.stringMatching(/^a1[\w-]{43}$/) });
    expect(mocks.anonymous.signOut).toHaveBeenCalledWith({ scope: "global" });
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "auth.signup.password_discarded" }));
  });

  it("si le mot de passe ne peut pas être remplacé, les sessions sont fermées quand même", async () => {
    withDigest(proofDigest("ma-preuve"));
    mocks.privileged.admin.updateUserById.mockResolvedValue({ error: offline() });

    await expect(confirmSignup(input, undefined, headers)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(mocks.anonymous.signOut).toHaveBeenCalledWith({ scope: "global" });
  });

  it("une révocation qui échoue est notée", async () => {
    withDigest(proofDigest("ma-preuve"));
    mocks.anonymous.signOut.mockResolvedValue({ error: offline() });

    await expect(confirmSignup(input, undefined, headers)).resolves.toEqual({ status: "choose_password" });
    expect(mocks.log.error).toHaveBeenCalledWith("auth.revoke_failed", expect.objectContaining({ userId: "awa" }));
  });

  it("un compte suspendu ne reçoit pas de jetons", async () => {
    mocks.adminProfile.mockResolvedValue({ data: { status: "suspended" }, error: null });

    await expect(confirmSignup(input, undefined, headers)).rejects.toMatchObject({ code: "ACCOUNT_SUSPENDED" });
  });

  it.each([
    [apiError("otp_expired", 403), "INVALID_CODE"],
    [apiError("validation_failed"), "INVALID_CODE"],
    [offline(), "SERVICE_UNAVAILABLE"],
  ])("%s devient %s", async (error, code) => {
    mocks.anonymous.verifyOtp.mockResolvedValue(refusal(error));

    await expect(confirmSignup(input, undefined, headers)).rejects.toMatchObject({ code });
  });

  it.each([
    ["sans session", { user: { id: "awa" }, session: null }],
    ["sans personne", { user: null, session }],
  ])("une réponse %s est une erreur interne", async (_name, data) => {
    mocks.anonymous.verifyOtp.mockResolvedValue({ data, error: null });

    await expect(confirmSignup(input, undefined, headers)).rejects.toMatchObject({ code: "INTERNAL" });
  });

  it("s'arrête à la limite d'essais, avant de présenter le code", async () => {
    mocks.consume.mockResolvedValue({ allowed: false, retryAfterSeconds: 600 });

    await expect(confirmSignup(input, undefined, headers)).rejects.toMatchObject({ code: "RATE_LIMITED" });
    expect(mocks.anonymous.verifyOtp).not.toHaveBeenCalled();
  });
});

describe("resendSignupCode", () => {
  it("demande un nouveau code", async () => {
    await resendSignupCode(email);

    expect(mocks.privileged.resend).toHaveBeenCalledWith({ type: "signup", email });
  });

  it.each([
    ["trop tôt après le précédent", apiError("over_email_send_rate_limit", 429)],
    ["une erreur du serveur", apiError("unexpected_failure", 500)],
  ])("ne dit rien quand Supabase répond %s", async (_name, error) => {
    mocks.privileged.resend.mockResolvedValue({ error });

    await expect(resendSignupCode(email)).resolves.toBeUndefined();
    expect(mocks.log.warn).toHaveBeenCalledWith("auth.resend_failed", expect.objectContaining({ status: error.status }));
  });

  it.each([
    ["le réseau est coupé", offline()],
    ["l'erreur n'a pas de statut", { name: "AuthError", message: "?" }],
  ])("le dit quand %s", async (_name, error) => {
    mocks.privileged.resend.mockResolvedValue({ error });

    await expect(resendSignupCode(email)).rejects.toThrow();
  });
});

describe("requestPasswordReset", () => {
  const input = { email, locale: "fr" as const, captchaToken: "jeton" };

  it("fait partir le code", async () => {
    await requestPasswordReset(input, headers);

    expect(mocks.privileged.resetPasswordForEmail).toHaveBeenCalledWith(email);
  });

  it("vérifie Turnstile avant de toucher au compteur de l'adresse", async () => {
    mocks.turnstile.mockResolvedValue("invalid");

    await expect(requestPasswordReset(input, headers)).rejects.toMatchObject({ code: "CAPTCHA_REQUIRED" });
    expect(mocks.consume).not.toHaveBeenCalled();
  });

  it("s'arrête à la limite", async () => {
    mocks.consume.mockResolvedValue({ allowed: false, retryAfterSeconds: 3600 });

    await expect(requestPasswordReset(input, headers)).rejects.toMatchObject({ code: "RATE_LIMITED", retryAfterSeconds: 3600 });
    expect(mocks.privileged.resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it.each([
    ["trop tôt après le précédent", apiError("over_email_send_rate_limit", 429)],
    ["l'envoi a échoué", apiError("unexpected_failure", 500)],
  ])("ne dit rien quand %s : ce pourrait n'arriver qu'aux adresses connues", async (_name, error) => {
    mocks.privileged.resetPasswordForEmail.mockResolvedValue({ error });

    await expect(requestPasswordReset(input, headers)).resolves.toBeUndefined();
    expect(mocks.log.warn).toHaveBeenCalledWith("auth.recover_failed", expect.objectContaining({ status: error.status }));
  });

  it.each([
    ["le réseau est coupé", offline()],
    ["l'erreur n'a pas de statut", { name: "AuthError", message: "?" }],
  ])("le dit quand %s", async (_name, error) => {
    mocks.privileged.resetPasswordForEmail.mockResolvedValue({ error });

    await expect(requestPasswordReset(input, headers)).rejects.toThrow();
  });
});

describe("resetPassword", () => {
  const input = { email, code: "123456", password: "Fromager2026", confirmPassword: "Fromager2026", locale: "fr" as const };

  it("vérifie le code, change le mot de passe, ferme toutes les sessions, écrit au journal", async () => {
    await resetPassword(input, headers);

    expect(mocks.anonymous.verifyOtp).toHaveBeenCalledWith({ type: "recovery", email, token: "123456" });
    expect(mocks.anonymous.updateUser).toHaveBeenCalledWith({ password: "Fromager2026" });
    expect(mocks.anonymous.signOut).toHaveBeenCalledWith({ scope: "global" });
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "auth.password.reset", actorId: "awa" }));
  });

  it("redemander le mot de passe actuel aboutit", async () => {
    mocks.anonymous.updateUser.mockResolvedValue({ error: apiError("same_password", 422) });

    await expect(resetPassword(input, headers)).resolves.toBeUndefined();
  });

  it.each([
    [apiError("weak_password", 422), "VALIDATION_FAILED"],
    [offline(), "SERVICE_UNAVAILABLE"],
  ])("changement refusé (%s) : %s, et la session du code est fermée", async (error, code) => {
    mocks.anonymous.updateUser.mockResolvedValue({ error });

    await expect(resetPassword(input, headers)).rejects.toMatchObject({ code });
    expect(mocks.anonymous.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("une révocation qui échoue est notée", async () => {
    mocks.anonymous.signOut.mockResolvedValue({ error: offline() });

    await resetPassword(input, headers);

    expect(mocks.log.error).toHaveBeenCalledWith("auth.revoke_failed", expect.objectContaining({ userId: "awa" }));
  });

  it.each([
    [apiError("otp_expired", 403), "INVALID_CODE"],
    [offline(), "SERVICE_UNAVAILABLE"],
  ])("code : %s devient %s", async (error, code) => {
    mocks.anonymous.verifyOtp.mockResolvedValue(refusal(error));

    await expect(resetPassword(input, headers)).rejects.toMatchObject({ code });
    expect(mocks.anonymous.updateUser).not.toHaveBeenCalled();
  });

  it.each([
    ["sans session", { user: { id: "awa" }, session: null }],
    ["sans personne", { user: null, session }],
  ])("une réponse %s est une erreur interne", async (_name, data) => {
    mocks.anonymous.verifyOtp.mockResolvedValue({ data, error: null });

    await expect(resetPassword(input, headers)).rejects.toMatchObject({ code: "INTERNAL" });
  });

  it("s'arrête à la limite d'essais, avant de présenter le code", async () => {
    mocks.consume.mockResolvedValue({ allowed: false, retryAfterSeconds: 900 });

    await expect(resetPassword(input, headers)).rejects.toMatchObject({ code: "RATE_LIMITED" });
    expect(mocks.anonymous.verifyOtp).not.toHaveBeenCalled();
  });
});

describe("changePassword", () => {
  const user: CurrentUser = { id: "awa", email, status: "active", roles: ["user"] };
  const input = { currentPassword: "Baobab2026", password: "Fromager2026", confirmPassword: "Fromager2026" };

  it("prouve le mot de passe actuel, le change, ferme les autres sessions et rend celle qui reste", async () => {
    await expect(changePassword(user, input, headers)).resolves.toEqual(tokens);

    expect(mocks.privileged.signInWithPassword).toHaveBeenCalledWith({ email, password: "Baobab2026" });
    expect(mocks.privileged.updateUser).toHaveBeenCalledWith({ password: "Fromager2026" });
    expect(mocks.privileged.signOut).toHaveBeenCalledWith({ scope: "others" });
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ action: "auth.password.change", actorId: "awa" }));
  });

  it("un compte sans adresse e-mail est refusé", async () => {
    await expect(changePassword({ ...user, email: null }, input, headers)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("s'arrête à la limite d'essais, avant de regarder le mot de passe", async () => {
    mocks.consume.mockResolvedValue({ allowed: false, retryAfterSeconds: 900 });

    await expect(changePassword(user, input, headers)).rejects.toMatchObject({ code: "RATE_LIMITED" });
    expect(mocks.privileged.signInWithPassword).not.toHaveBeenCalled();
  });

  it("un mot de passe actuel faux désigne son champ", async () => {
    mocks.privileged.signInWithPassword.mockResolvedValue(refusal(apiError("invalid_credentials")));

    await expect(changePassword(user, input, headers)).rejects.toMatchObject({ code: "INVALID_CREDENTIALS", fields: ["currentPassword"] });
  });

  it("une panne n'est pas présentée comme un mot de passe faux", async () => {
    mocks.privileged.signInWithPassword.mockResolvedValue(refusal(offline()));

    await expect(changePassword(user, input, headers)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("une session qui n'est pas celle de la personne est refusée", async () => {
    mocks.privileged.signInWithPassword.mockResolvedValue({ data: { user: { id: "moussa" }, session }, error: null });

    await expect(changePassword(user, input, headers)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mocks.privileged.updateUser).not.toHaveBeenCalled();
  });

  it("un compte suspendu ne change rien", async () => {
    mocks.adminProfile.mockResolvedValue({ data: { status: "suspended" }, error: null });

    await expect(changePassword(user, input, headers)).rejects.toMatchObject({ code: "ACCOUNT_SUSPENDED" });
    expect(mocks.privileged.updateUser).not.toHaveBeenCalled();
  });

  it("garder le même mot de passe aboutit", async () => {
    mocks.privileged.updateUser.mockResolvedValue({ error: apiError("same_password", 422) });

    await expect(changePassword(user, input, headers)).resolves.toEqual(tokens);
  });

  it.each([
    [apiError("weak_password", 422), "VALIDATION_FAILED"],
    [offline(), "SERVICE_UNAVAILABLE"],
  ])("changement refusé (%s) : %s, et la session ouverte pour l'occasion est fermée", async (error, code) => {
    mocks.privileged.updateUser.mockResolvedValue({ error });

    await expect(changePassword(user, input, headers)).rejects.toMatchObject({ code });
    expect(mocks.privileged.signOut).toHaveBeenCalledWith({ scope: "local" });
  });

  it("une révocation qui échoue est notée", async () => {
    mocks.privileged.signOut.mockResolvedValue({ error: offline() });

    await changePassword(user, input, headers);

    expect(mocks.log.error).toHaveBeenCalledWith("auth.revoke_failed", expect.objectContaining({ userId: "awa" }));
  });
});

describe("session du navigateur", () => {
  describe("closeEverySession", () => {
    it("ferme les sessions de tous les appareils, puis celle de ce navigateur", async () => {
      await closeEverySession();

      expect(mocks.server.auth.signOut.mock.calls).toEqual([[{ scope: "global" }], [{ scope: "local" }]]);
    });

    it("Supabase Auth ne répond pas : l'échec remonte, rien n'est annoncé comme fait", async () => {
      mocks.server.auth.signOut.mockResolvedValue({ error: offline() });

      await expect(closeEverySession()).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
      expect(mocks.server.auth.signOut).toHaveBeenCalledOnce();
    });
  });

  it("openBrowserSession pose la session et le témoin, lisible par la page", async () => {
    await openBrowserSession(tokens);

    expect(mocks.server.auth.setSession).toHaveBeenCalledWith(tokens);
    expect(mocks.cookies.set).toHaveBeenCalledWith(
      "ptm_signed_in",
      "1",
      expect.objectContaining({ httpOnly: false, sameSite: "lax", path: "/" }),
    );
  });

  it("openBrowserSession ne pose pas de témoin si la session est refusée", async () => {
    mocks.server.auth.setSession.mockResolvedValue({ error: offline() });

    await expect(openBrowserSession(tokens)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(mocks.cookies.set).not.toHaveBeenCalled();
  });

  describe("closeBrowserSession", () => {
    beforeEach(() => {
      mocks.cookies.getAll.mockReturnValue([
        { name: "sb-127-auth-token.0", value: "a" },
        { name: "sb-127-auth-token.1", value: "b" },
        { name: "NEXT_LOCALE", value: "fr" },
      ]);
    });

    it.each([
      ["tout va bien", () => mocks.server.auth.signOut.mockResolvedValue(ok)],
      ["Supabase Auth répond une erreur", () => mocks.server.auth.signOut.mockResolvedValue({ error: offline() })],
      ["Supabase Auth lève", () => mocks.server.auth.signOut.mockRejectedValue(new TypeError("fetch failed"))],
    ])("efface les cookies de session et le témoin, et rien d'autre, quand %s", async (_name, arrange) => {
      arrange();

      await closeBrowserSession();

      expect(mocks.server.auth.signOut).toHaveBeenCalledWith({ scope: "local" });
      expect(mocks.cookies.delete.mock.calls).toEqual([["sb-127-auth-token.0"], ["sb-127-auth-token.1"], ["ptm_signed_in"]]);
    });
  });

  describe("readAccountSummary", () => {
    it("rend null pour un visiteur", async () => {
      mocks.currentUser.mockResolvedValue(null);

      await expect(readAccountSummary()).resolves.toBeNull();
    });

    it.each([
      [{ first_name: "Awa" }, "Awa"],
      [{ first_name: null }, null],
      [null, null],
    ])("ne rend que l’identifiant et le prénom : %j donne %j", async (data, firstName) => {
      mocks.currentUser.mockResolvedValue({ id: "awa" });
      mocks.server.profile.mockResolvedValue({ data, error: null });

      await expect(readAccountSummary()).resolves.toEqual({ id: "awa", firstName });
    });

    it("signale une panne", async () => {
      mocks.currentUser.mockResolvedValue({ id: "awa" });
      mocks.server.profile.mockResolvedValue({ data: null, error: { message: "panne" } });

      await expect(readAccountSummary()).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    });
  });
});
