import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";

import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { test, type Cookie } from "@playwright/test";

// Comptes du seed (supabase/seed.sql). Ils n'existent que dans la base locale.
const accounts = {
  user: "utilisateur@plantelemonde.test",
  moderator: "moderateur@plantelemonde.test",
};
export const PASSWORD = "Arbre2026test";

export type Account = keyof typeof accounts;

/**
 * Adresse et clés du Supabase local, pour le serveur testé et pour ouvrir de vraies sessions.
 * playwright.config.ts l'appelle une fois ; les processus de test héritent du résultat.
 * Sans Supabase local, les tests des pages privées sont ignorés (ils sont obligatoires en CI).
 */
export function localSupabase(): { url: string; dbUrl: string; anonKey: string; serviceRoleKey: string } | null {
  if (process.env.E2E_SUPABASE !== undefined) {
    return process.env.E2E_SUPABASE ? (JSON.parse(process.env.E2E_SUPABASE) as ReturnType<typeof localSupabase>) : null;
  }

  let found: ReturnType<typeof localSupabase> = null;
  try {
    const cli = createRequire(__filename).resolve("supabase/dist/supabase.js");
    const output = execFileSync(process.execPath, [cli, "status", "--output", "json"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    const status = JSON.parse(output.slice(output.indexOf("{"), output.lastIndexOf("}") + 1)) as Record<string, string>;
    const { API_URL: url, DB_URL: dbUrl, ANON_KEY: anonKey, SERVICE_ROLE_KEY: serviceRoleKey } = status;
    const local = (address: string) => ["127.0.0.1", "localhost"].includes(new URL(address).hostname);
    if (url && dbUrl && anonKey && serviceRoleKey && local(url) && local(dbUrl)) {
      found = { url, dbUrl, anonKey, serviceRoleKey };
    }
  } catch {
    // La sortie de la CLI contient des clés : elle n'est recopiée nulle part.
  }

  if (!found && process.env.CI) throw new Error("En CI, les tests end-to-end ont besoin du Supabase local : npm run db:start");
  process.env.E2E_SUPABASE = found ? JSON.stringify(found) : "";
  return found;
}

const sessions = new Map<Account, Promise<Cookie[]>>();

/** Client Service Role du Supabase local, pour préparer les données d'un test et les vérifier. */
export function trustedClient() {
  const supabase = localSupabase();
  if (!supabase) throw new Error("Supabase local absent");
  return createClient(supabase.url, supabase.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function openSession(email: string, baseURL: string): Promise<Cookie[]> {
  const supabase = localSupabase();
  if (!supabase) throw new Error("Supabase local absent");

  const jar = new Map<string, string>();
  const client = createServerClient(supabase.url, supabase.anonKey, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (list) => {
        for (const { name, value } of list) jar.set(name, value);
      },
    },
  });
  // Supabase Auth exige un captcha, dont seule la clé Service Role est dispensée.
  const signedIn = await trustedClient().auth.signInWithPassword({ email, password: PASSWORD });
  if (signedIn.error) throw new Error(`Connexion du compte de test « ${email} » impossible : ${signedIn.error.message}`);
  const { error } = await client.auth.setSession(signedIn.data.session);
  if (error) throw new Error(`Session du compte de test « ${email} » impossible : ${error.message}`);
  for (let wait = 0; jar.size === 0 && wait < 40; wait++) await new Promise((done) => setTimeout(done, 50));

  return [...jar].map(([name, value]) => ({
    name,
    value,
    domain: new URL(baseURL).hostname,
    path: "/",
    expires: -1,
    httpOnly: true,
    secure: false,
    sameSite: "Lax",
  }));
}

/** Les cookies de session d'un compte du seed. Une connexion par compte et par processus de test. */
export function sessionCookies(account: Account, baseURL: string): Promise<Cookie[]> {
  let cookies = sessions.get(account);
  if (!cookies) {
    cookies = openSession(accounts[account], baseURL);
    sessions.set(account, cookies);
  }
  return cookies;
}

type TemporaryAccount = {
  id: string;
  email: string;
  password: string;
  cookies: Cookie[];
  remove: () => Promise<void>;
};

/**
 * Un compte créé pour un seul test, et sa session. Pour un test qui change le compte lui-même
 * (rôles, notifications) : les comptes du seed doivent rester tels que le seed les a posés.
 */
export async function temporaryAccount(baseURL: string): Promise<TemporaryAccount> {
  const trusted = trustedClient();
  const email = `e2e-${randomUUID()}@example.test`;
  const created = await trusted.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { first_name: "Awa", last_name: "Diatta" },
  });
  if (created.error) throw new Error(`Création du compte jetable impossible : ${created.error.message}`);
  const { id } = created.data.user;
  return {
    id,
    email,
    password: PASSWORD,
    cookies: await openSession(email, baseURL),
    remove: async () => {
      const { error } = await trusted.auth.admin.deleteUser(id);
      if (error) throw new Error(`Suppression du compte jetable impossible : ${error.message}`);
    },
  };
}

/**
 * À appeler dans un `describe` : ses tests s'exécutent connectés avec ce compte.
 * Sans compte, ils restent ceux d'un visiteur.
 */
export function useSession(account: Account | undefined) {
  if (!account) return;

  test.skip(!localSupabase(), "Supabase local requis : npm run db:start");
  test.beforeEach(async ({ context, baseURL }) => {
    await context.addCookies(await sessionCookies(account, baseURL!));
  });
}
