/**
 * L'authentification contre le vrai Supabase local : vrais comptes, vrais codes lus dans Mailpit,
 * vraies sessions. Seuls Turnstile et les cookies de Next.js sont simulés.
 */
import { randomUUID } from "node:crypto";

import { createClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, describe, expect, inject, it, vi } from "vitest";

import { proofDigest } from "@/lib/auth/signup-proof";
import { SIGNED_IN_COOKIE } from "@/lib/auth/session-hint";
import type { ErrorCode } from "@/lib/security/errors";
import type { CurrentUser } from "@/lib/auth/current-user";
import { findPendingSignup } from "@/services/auth/accounts";
import { privilegedAuth } from "@/services/auth/clients";
import { logIn } from "@/services/auth/login";
import { changePassword, requestPasswordReset, resetPassword } from "@/services/auth/password";
import { closeBrowserSession, openBrowserSession, readAccountSummary } from "@/services/auth/session";
import { registerAccount } from "@/services/auth/signup";
import { confirmSignup, resendSignupCode } from "@/services/auth/verification";

import { countMails, waitForMail } from "../../helpers/mailpit";
import { anonClient, cleanup, closePool, createUser, PASSWORD, service, sql, trackUser } from "../db/helpers/db";

const jar = vi.hoisted(() => new Map<string, string>());

vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => {
      if (value) jar.set(name, value);
      else jar.delete(name);
    },
    delete: (name: string) => {
      jar.delete(name);
    },
  }),
}));

// Cloudflare est hors du sujet ici : ses réponses sont testées dans tests/unit.
vi.mock("@/lib/security/turnstile", () => ({ verifyTurnstile: async () => "valid" }));

const config = inject("supabase");
const headers = new Headers();

const address = () => `test-${randomUUID()}@plantelemonde.test`;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
// Supabase Auth local refuse deux e-mails à la même adresse à moins d'une seconde d'écart.
const betweenEmails = () => pause(1200);

async function signUp(email: string, password = PASSWORD, names = { firstName: "Awa", lastName: "Diatta" }) {
  const { proof } = await registerAccount(
    { ...names, email, password, confirmPassword: password, locale: "fr", captchaToken: "jeton" },
    headers,
  );
  const id = await userId(email);
  if (id) trackUser(id);
  return proof;
}

async function userId(email: string): Promise<string | null> {
  const rows = await sql<{ id: string }>("select id from auth.users where email = $1", [email]);
  return rows[0]?.id ?? null;
}

async function isConfirmed(email: string): Promise<boolean> {
  const rows = await sql<{ confirmed: boolean }>(
    "select email_confirmed_at is not null as confirmed from auth.users where email = $1",
    [email],
  );
  return rows[0]?.confirmed ?? false;
}

async function sessionCount(id: string): Promise<number> {
  const rows = await sql<{ count: number }>("select count(*)::int as count from auth.sessions where user_id = $1", [id]);
  return rows[0]!.count;
}

async function codeFor(email: string, count = 1): Promise<string> {
  const mail = await waitForMail(email, count);
  if (!mail.code) throw new Error(`L'e-mail « ${mail.subject} » ne porte aucun code`);
  return mail.code;
}

const wrong = (code: string) => (code === "000000" ? "111111" : "000000");

/** Essaie de se connecter, directement auprès de Supabase Auth. */
async function canLogIn(email: string, password: string): Promise<boolean> {
  const { error } = await privilegedAuth().signInWithPassword({ email, password });
  return !error;
}

const logInWith = (email: string, password: string) => logIn({ email, password, locale: "fr" }, headers);
const failsWith = (code: ErrorCode) => expect.objectContaining({ code });

beforeAll(() => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", config.apiUrl);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", config.anonKey);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", config.serviceRoleKey);
  // Propre à ce fichier : les compteurs de débit d'une exécution précédente ne comptent pas.
  vi.stubEnv("IP_HASH_SALT", `sel-${randomUUID()}`);
});

afterEach(() => {
  jar.clear();
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await sql("delete from public.rate_limits where key like 'auth.%'");
  await cleanup();
  await closePool();
});

describe("inscription", () => {
  it("crée le compte non confirmé, son profil avec nom et prénom, et le seul rôle user", async () => {
    const email = address();
    await signUp(email, PASSWORD, { firstName: "Ndèye Fatou", lastName: "N’Diaye" });

    const id = await userId(email);
    expect(id).not.toBeNull();
    expect(await isConfirmed(email)).toBe(false);
    expect(await sql("select first_name, last_name, status from public.profiles where id = $1", [id])).toEqual([
      { first_name: "Ndèye Fatou", last_name: "N’Diaye", status: "active" },
    ]);
    expect(await sql("select role from public.user_roles where user_id = $1", [id])).toEqual([{ role: "user" }]);
  });

  it("enregistre le pays détecté par Vercel", async () => {
    vi.stubEnv("VERCEL", "1");
    try {
      const email = address();
      await registerAccount(
        { firstName: "Awa", lastName: "Diatta", email, password: PASSWORD, confirmPassword: PASSWORD, locale: "fr", captchaToken: "jeton" },
        new Headers({ "x-vercel-ip-country": "SN" }),
      );
      const id = await userId(email);
      trackUser(id!);

      expect(await sql("select country_code from public.profiles where id = $1", [id])).toEqual([{ country_code: "SN" }]);
    } finally {
      vi.stubEnv("VERCEL", "");
    }
  });

  it("envoie un code à six chiffres, sans lien, avec le nom et la signature", async () => {
    const email = address();
    await signUp(email);

    const mail = await waitForMail(email);
    expect(mail.code).toMatch(/^\d{6}$/);
    expect(mail.text).toContain("PlanteleMonde");
    expect(mail.text).toContain("Un arbre, un geste, un avenir pour le Monde.");
    expect(mail.text).not.toMatch(/https?:\/\//);
  });

  it("ignore les métadonnées malveillantes", async () => {
    const email = address();
    const { error } = await privilegedAuth().signUp({
      email,
      password: PASSWORD,
      options: {
        data: {
          first_name: "<script>alert(1)</script>",
          last_name: "Diatta",
          role: "superadmin",
          roles: ["admin"],
          status: "suspended",
          approved_trees_count: 999,
        },
      },
    });
    expect(error).toBeNull();
    const id = (await userId(email))!;
    trackUser(id);

    expect(
      await sql("select first_name, last_name, status, approved_trees_count from public.profiles where id = $1", [id]),
    ).toEqual([{ first_name: null, last_name: "Diatta", status: "active", approved_trees_count: 0 }]);
    expect(await sql("select role from public.user_roles where user_id = $1", [id])).toEqual([{ role: "user" }]);
  });

  it("répond de la même façon pour une adresse déjà confirmée, sans rien changer ni envoyer", async () => {
    const { id, email } = await createUser({ first_name: "Awa", last_name: "Diatta" });

    const proof = await signUp(email, "Intrus2026test", { firstName: "Intrus", lastName: "Intrus" });

    expect(proof).toMatch(/^[\w-]{43}$/);
    expect(await userId(email)).toBe(id);
    expect(await canLogIn(email, PASSWORD)).toBe(true);
    expect(await canLogIn(email, "Intrus2026test")).toBe(false);
    expect(await sql("select first_name from public.profiles where id = $1", [id])).toEqual([{ first_name: "Awa" }]);
    expect(await countMails(email)).toBe(0);
  });

  it("appelé directement avec la clé publique et sans captcha, Supabase Auth refuse", async () => {
    const email = address();
    const { error } = await anonClient().auth.signUp({ email, password: PASSWORD });

    expect(error?.code).toBe("captcha_failed");
    expect(await userId(email)).toBeNull();
  });
});

describe("vérification du code", () => {
  it("le bon code confirme l'adresse et ouvre une session", async () => {
    const email = address();
    const proof = await signUp(email);

    const result = await confirmSignup({ email, code: await codeFor(email) }, proof, headers);

    expect(result.status).toBe("signed_in");
    expect(await isConfirmed(email)).toBe(true);
  });

  it("un code faux ne valide pas le compte", async () => {
    const email = address();
    const proof = await signUp(email);
    const code = await codeFor(email);

    await expect(confirmSignup({ email, code: wrong(code) }, proof, headers)).rejects.toThrow(failsWith("INVALID_CODE"));
    expect(await isConfirmed(email)).toBe(false);
  });

  it("un code expiré ne valide pas le compte", async () => {
    const email = address();
    const proof = await signUp(email);
    const code = await codeFor(email);
    await sql("update auth.users set confirmation_sent_at = now() - interval '11 minutes' where email = $1", [email]);
    await sql(
      "update auth.one_time_tokens set created_at = now() - interval '11 minutes', updated_at = now() - interval '11 minutes' where relates_to = $1",
      [email],
    );

    await expect(confirmSignup({ email, code }, proof, headers)).rejects.toThrow(failsWith("INVALID_CODE"));
    expect(await isConfirmed(email)).toBe(false);
  });

  it("un code déjà utilisé ne sert pas deux fois", async () => {
    const email = address();
    const proof = await signUp(email);
    const code = await codeFor(email);
    await confirmSignup({ email, code }, proof, headers);

    await expect(confirmSignup({ email, code }, proof, headers)).rejects.toThrow(failsWith("INVALID_CODE"));
  });

  it("après cinq essais, même le bon code est refusé pour un temps", async () => {
    const email = address();
    const proof = await signUp(email);
    const code = await codeFor(email);

    for (let attempt = 0; attempt < 5; attempt++) {
      await expect(confirmSignup({ email, code: wrong(code) }, proof, headers)).rejects.toThrow(failsWith("INVALID_CODE"));
    }

    await expect(confirmSignup({ email, code }, proof, headers)).rejects.toThrow(failsWith("RATE_LIMITED"));
    expect(await isConfirmed(email)).toBe(false);
  });

  it("renvoie un nouveau code sur demande", async () => {
    const email = address();
    await signUp(email);
    await waitForMail(email, 1);
    await betweenEmails();

    await resendSignupCode(email);

    expect((await waitForMail(email, 2)).code).toMatch(/^\d{6}$/);
  });

  it("une demande de renvoi pour une adresse inconnue répond comme les autres, et n'envoie rien", async () => {
    const email = address();

    await expect(resendSignupCode(email)).resolves.toBeUndefined();
    expect(await countMails(email)).toBe(0);
  });
});

describe("double inscription, avant confirmation", () => {
  it("la dernière inscription remplace la précédente : un seul compte, avec ses nom et mot de passe", async () => {
    const email = address();
    await signUp(email, "Premier2026test", { firstName: "Premier", lastName: "Essai" });
    await betweenEmails();

    const proof = await signUp(email, "Second2026test", { firstName: "Second", lastName: "Essai" });
    const result = await confirmSignup({ email, code: await codeFor(email, 2) }, proof, headers);

    expect(result.status).toBe("signed_in");
    expect(await sql("select count(*)::int as count from auth.users where email = $1", [email])).toEqual([{ count: 1 }]);
    expect(await sql("select first_name from public.profiles where id = $1", [await userId(email)])).toEqual([
      { first_name: "Second" },
    ]);
    expect(await canLogIn(email, "Second2026test")).toBe(true);
  });

  it("quelqu'un qui inscrit l'adresse d'une autre personne avant elle n'obtient pas son compte", async () => {
    const email = address();
    await signUp(email, "Intrus2026test");
    await waitForMail(email, 1);
    await betweenEmails();

    // La vraie personne s'inscrit ensuite, et confirme avec le code qu'elle reçoit.
    const proof = await signUp(email, "Titulaire2026");
    await confirmSignup({ email, code: await codeFor(email, 2) }, proof, headers);

    expect(await canLogIn(email, "Intrus2026test")).toBe(false);
    expect(await canLogIn(email, "Titulaire2026")).toBe(true);
  });

  it("quelqu'un qui réinscrit l'adresse pendant qu'elle attend son code n'obtient pas non plus le compte", async () => {
    const email = address();
    const ownProof = await signUp(email, "Titulaire2026");
    await waitForMail(email, 1);
    await betweenEmails();
    await signUp(email, "Intrus2026test");

    // La personne saisit le dernier code reçu, dans son navigateur à elle.
    const result = await confirmSignup({ email, code: await codeFor(email, 2) }, ownProof, headers);

    expect(result).toEqual({ status: "choose_password" });
    expect(await isConfirmed(email)).toBe(true);
    expect(await canLogIn(email, "Intrus2026test")).toBe(false);
    expect(await sessionCount((await userId(email))!)).toBe(0);
  });

  it("sans la preuve du navigateur, le code confirme l'adresse mais le mot de passe est à rechoisir", async () => {
    const email = address();
    await signUp(email);

    const result = await confirmSignup({ email, code: await codeFor(email) }, undefined, headers);

    expect(result).toEqual({ status: "choose_password" });
    expect(await canLogIn(email, PASSWORD)).toBe(false);
  });
});

describe("connexion", () => {
  it("rend les jetons d'une session pour le bon mot de passe", async () => {
    const { email } = await createUser();

    const result = await logInWith(email, PASSWORD);

    expect(result).toEqual({
      status: "signed_in",
      tokens: { access_token: expect.any(String), refresh_token: expect.any(String) },
    });
  });

  it("refuse de la même façon un mauvais mot de passe et une adresse inconnue", async () => {
    const { email } = await createUser();

    await expect(logInWith(email, "Mauvais2026")).rejects.toThrow(failsWith("INVALID_CREDENTIALS"));
    await expect(logInWith(address(), PASSWORD)).rejects.toThrow(failsWith("INVALID_CREDENTIALS"));
  });

  it("ne laisse aucune session à un compte suspendu", async () => {
    const { id, email } = await createUser();
    await sql("update public.profiles set status = 'suspended' where id = $1", [id]);

    await expect(logInWith(email, PASSWORD)).rejects.toThrow(failsWith("ACCOUNT_SUSPENDED"));
    expect(await sessionCount(id)).toBe(0);
  });

  it("ne dit pas qu'un compte est suspendu à qui ne connaît pas son mot de passe", async () => {
    const { id, email } = await createUser();
    await sql("update public.profiles set status = 'suspended' where id = $1", [id]);

    await expect(logInWith(email, "Mauvais2026")).rejects.toThrow(failsWith("INVALID_CREDENTIALS"));
  });

  it("bloque l'adresse après dix essais, avec le délai à attendre", async () => {
    const { email } = await createUser();
    for (let attempt = 0; attempt < 10; attempt++) {
      await expect(logInWith(email, "Mauvais2026")).rejects.toThrow(failsWith("INVALID_CREDENTIALS"));
    }

    await expect(logInWith(email, PASSWORD)).rejects.toThrow(
      expect.objectContaining({ code: "RATE_LIMITED", retryAfterSeconds: expect.any(Number) }),
    );
  });

  it("compte non confirmé, bon mot de passe : un code part, et ce navigateur pourra le saisir", async () => {
    const email = address();
    await signUp(email, PASSWORD, { firstName: "Moussa", lastName: "Sagna" });
    await waitForMail(email, 1);
    await betweenEmails();

    const result = await logInWith(email, PASSWORD);

    expect(result.status).toBe("unconfirmed");
    const proof = result.status === "unconfirmed" ? result.proof : undefined;
    const id = (await userId(email))!;
    const { data } = await service.auth.admin.getUserById(id);
    expect(data.user?.user_metadata).toMatchObject({
      first_name: "Moussa",
      last_name: "Sagna",
      signup_proof: proofDigest(proof!),
    });
    const confirmation = await confirmSignup({ email, code: await codeFor(email, 2) }, proof, headers);
    expect(confirmation.status).toBe("signed_in");
  });

  it("compte non confirmé, mauvais mot de passe : rien ne part et rien n'est dit", async () => {
    const email = address();
    await signUp(email);
    await waitForMail(email, 1);
    await betweenEmails();

    await expect(logInWith(email, "Mauvais2026")).rejects.toThrow(failsWith("INVALID_CREDENTIALS"));
    expect(await countMails(email)).toBe(1);
  });
});

describe("la session dans le navigateur", () => {
  it("s'ouvre en cookies, donne le prénom à l'en-tête, puis se ferme et est révoquée", async () => {
    const { id, email } = await createUser({ first_name: "Awa", last_name: "Diatta" });
    const result = await logInWith(email, PASSWORD);
    if (result.status !== "signed_in") throw new Error("connexion attendue");

    await openBrowserSession(result.tokens);
    expect([...jar.keys()].some((name) => /^sb-.+-auth-token/.test(name))).toBe(true);
    expect(jar.get(SIGNED_IN_COOKIE)).toBe("1");
    expect(await readAccountSummary()).toEqual({ id: expect.any(String), firstName: "Awa" });

    await closeBrowserSession();
    expect([...jar.keys()]).toEqual([]);
    expect(await sessionCount(id)).toBe(0);
    expect(await readAccountSummary()).toBeNull();
  });
});

describe("mot de passe oublié", () => {
  const ask = (email: string) => requestPasswordReset({ email, locale: "fr", captchaToken: "jeton" }, headers);

  it("envoie un code de récupération à une adresse qui a un compte", async () => {
    const { email } = await createUser();

    await ask(email);

    const mail = await waitForMail(email);
    expect(mail.code).toMatch(/^\d{6}$/);
    expect(mail.subject).toContain("Nouveau mot de passe");
  });

  it("répond de la même façon pour une adresse inconnue, et n'envoie rien", async () => {
    const email = address();

    await expect(ask(email)).resolves.toBeUndefined();
    expect(await countMails(email)).toBe(0);
  });

  it.each([
    ["qui a un compte", async () => (await createUser()).email],
    ["inconnue", async () => address()],
  ])("bloque la sixième demande de l'heure, pour une adresse %s", async (_name, make) => {
    const email = await make();
    for (let request = 0; request < 5; request++) {
      await expect(ask(email)).resolves.toBeUndefined();
    }

    await expect(ask(email)).rejects.toThrow(
      expect.objectContaining({ code: "RATE_LIMITED", retryAfterSeconds: expect.any(Number) }),
    );
  });

  it("ne garde aucune adresse en clair dans les compteurs de débit", async () => {
    const email = address();
    await ask(email);

    const rows = await sql<{ key: string }>("select key from public.rate_limits where key like 'auth.%'");
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.filter(({ key }) => key.includes("@"))).toEqual([]);
  });
});

describe("réinitialisation du mot de passe", () => {
  const reset = (email: string, code: string, password = "Baobab2026") =>
    resetPassword({ email, code, password, confirmPassword: password, locale: "fr" }, headers);

  async function withCode() {
    const { id, email } = await createUser();
    await requestPasswordReset({ email, locale: "fr", captchaToken: "jeton" }, headers);
    return { id, email, code: await codeFor(email) };
  }

  it("le code change le mot de passe, ferme toutes les sessions et prévient la personne", async () => {
    const { id, email, code } = await withCode();
    const other = await privilegedAuth().signInWithPassword({ email, password: PASSWORD });
    expect(other.error).toBeNull();

    await reset(email, code);

    expect(await sessionCount(id)).toBe(0);
    expect(await canLogIn(email, PASSWORD)).toBe(false);
    expect(await canLogIn(email, "Baobab2026")).toBe(true);
    expect((await waitForMail(email, 2)).subject).toContain("Votre mot de passe PlanteleMonde a changé");
  });

  it("un code faux ne change rien", async () => {
    const { email, code } = await withCode();

    await expect(reset(email, wrong(code))).rejects.toThrow(failsWith("INVALID_CODE"));
    expect(await canLogIn(email, PASSWORD)).toBe(true);
  });

  it("un code expiré ne change rien", async () => {
    const { email, code } = await withCode();
    await sql("update auth.users set recovery_sent_at = now() - interval '11 minutes' where email = $1", [email]);
    await sql(
      "update auth.one_time_tokens set created_at = now() - interval '11 minutes', updated_at = now() - interval '11 minutes' where relates_to = $1",
      [email],
    );

    await expect(reset(email, code)).rejects.toThrow(failsWith("INVALID_CODE"));
    expect(await canLogIn(email, PASSWORD)).toBe(true);
  });

  it("un code déjà utilisé ne sert pas deux fois", async () => {
    const { email, code } = await withCode();
    await reset(email, code);

    await expect(reset(email, code, "Fromager2026")).rejects.toThrow(failsWith("INVALID_CODE"));
    expect(await canLogIn(email, "Fromager2026")).toBe(false);
  });

  it("redemander le mot de passe actuel n'est pas une erreur", async () => {
    const { email, code } = await withCode();

    await expect(reset(email, code, PASSWORD)).resolves.toBeUndefined();
    expect(await canLogIn(email, PASSWORD)).toBe(true);
  });
});

describe("modification du mot de passe", () => {
  async function connected() {
    const { id, email } = await createUser();
    const user: CurrentUser = { id, email, status: "active", roles: ["user"] };
    return { id, email, user };
  }

  const change = (user: CurrentUser, currentPassword: string) =>
    changePassword(user, { currentPassword, password: "Fromager2026", confirmPassword: "Fromager2026" }, headers);

  it("révoque les autres sessions et en laisse une, utilisable", async () => {
    const { id, email, user } = await connected();
    const phone = await privilegedAuth().signInWithPassword({ email, password: PASSWORD });
    const laptop = await privilegedAuth().signInWithPassword({ email, password: PASSWORD });
    expect(await sessionCount(id)).toBe(2);

    const tokens = await change(user, PASSWORD);

    expect(await sessionCount(id)).toBe(1);
    for (const session of [phone.data.session!, laptop.data.session!]) {
      const { error } = await anonClient().auth.refreshSession({ refresh_token: session.refresh_token });
      expect(error).not.toBeNull();
    }
    const client = createClient(config.apiUrl, config.anonKey, { auth: { persistSession: false } });
    expect((await client.auth.setSession(tokens)).error).toBeNull();
    expect(await canLogIn(email, "Fromager2026")).toBe(true);
  });

  it("exige le mot de passe actuel", async () => {
    const { email, user } = await connected();

    await expect(change(user, "Mauvais2026")).rejects.toThrow(
      expect.objectContaining({ code: "INVALID_CREDENTIALS", fields: ["currentPassword"] }),
    );
    expect(await canLogIn(email, PASSWORD)).toBe(true);
  });

  it("est refusée à un compte suspendu", async () => {
    const { id, email, user } = await connected();
    await sql("update public.profiles set status = 'suspended' where id = $1", [id]);

    await expect(change(user, PASSWORD)).rejects.toThrow(failsWith("ACCOUNT_SUSPENDED"));
    expect(await canLogIn(email, PASSWORD)).toBe(true);
  });
});

describe("pending_signup_id", () => {
  it("ne rend ni un compte confirmé, ni une adresse inconnue", async () => {
    const { email } = await createUser();

    expect(await findPendingSignup(email)).toBeNull();
    expect(await findPendingSignup(address())).toBeNull();
  });

  it("ne rend pas un compte invité", async () => {
    const email = address();
    await signUp(email);
    expect(await findPendingSignup(email)).not.toBeNull();

    await sql("update auth.users set invited_at = now() where email = $1", [email]);
    expect(await findPendingSignup(email)).toBeNull();
  });

  it("est fermée aux visiteurs comme aux personnes connectées", async () => {
    const { email } = await createUser();
    const visitor = await anonClient().rpc("pending_signup_id", { p_email: email });
    expect(visitor.error?.code).toBe("42501");

    const client = anonClient();
    const { data } = await privilegedAuth().signInWithPassword({ email, password: PASSWORD });
    await client.auth.setSession(data.session!);
    const member = await client.rpc("pending_signup_id", { p_email: email });
    expect(member.error?.code).toBe("42501");
  });
});
