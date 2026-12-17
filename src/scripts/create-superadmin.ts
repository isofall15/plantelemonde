/**
 * Donne le rôle `superadmin` à un compte déjà inscrit. À lancer à la main, depuis l'ordinateur de
 * la personne responsable, avec la clé Service Role : aucune route ni aucun écran n'en fait autant.
 *
 *   node --env-file=.env.local src/scripts/create-superadmin.ts adresse@exemple.org
 *
 * Mode d'emploi : docs/SUPABASE_SETUP.md. Ce fichier est exécuté tel quel par Node : ni alias
 * `@/`, ni import d'un module `server-only`.
 */
import { pathToFileURL } from "node:url";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "../types/supabase";

export type Outcome = "granted" | "already" | "unknown_account" | "unconfirmed" | "suspended";

const messages: Record<Outcome, string> = {
  granted: "C'est fait : ce compte est superadministrateur.",
  already: "Ce compte est déjà superadministrateur. Rien n'a changé.",
  unknown_account: "Aucun compte ne porte cette adresse. Inscrivez-vous d'abord sur le site, puis relancez.",
  unconfirmed: "Ce compte n'a pas encore confirmé son adresse. Saisissez le code reçu par e-mail, puis relancez.",
  suspended: "Ce compte est suspendu. Rien n'a changé.",
};

function failed(step: string, error: { message: string }): Error {
  return new Error(`${step} : ${error.message}`);
}

export async function grantSuperadmin(client: SupabaseClient<Database>, email: string): Promise<Outcome> {
  const found = await client.rpc("user_id_by_email", { p_email: email });
  if (found.error) throw failed("Recherche du compte impossible", found.error);
  const id = found.data;
  if (!id) return "unknown_account";

  const account = await client.auth.admin.getUserById(id);
  if (account.error) throw failed("Lecture du compte impossible", account.error);
  if (!account.data.user.email_confirmed_at) return "unconfirmed";

  const profile = await client.from("profiles").select("status").eq("id", id).single();
  if (profile.error) throw failed("Lecture du profil impossible", profile.error);
  if (profile.data.status !== "active") return "suspended";

  const granted = await client.from("user_roles").insert({ user_id: id, role: "superadmin" });
  // Clé primaire (compte, rôle) : le rôle était déjà là.
  if (granted.error?.code === "23505") return "already";
  if (granted.error) throw failed("Attribution du rôle impossible", granted.error);

  const audit = await client.from("audit_logs").insert({
    action: "role.grant",
    entity: "user",
    entity_id: id,
    metadata: { role: "superadmin", via: "create-superadmin" },
  });
  if (audit.error) throw failed("Le rôle est donné, mais le journal d'audit n'a pas pu être écrit", audit.error);
  return "granted";
}

async function main(): Promise<void> {
  const email = process.argv[2]?.trim();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!email || !email.includes("@")) {
    console.error("Usage : node --env-file=.env.local src/scripts/create-superadmin.ts adresse@exemple.org");
    process.exit(2);
  }
  if (!url || !key) {
    console.error("NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY doivent être définies (option --env-file).");
    process.exit(2);
  }

  console.log(`Projet Supabase : ${new URL(url).host}`);
  const client = createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const outcome = await grantSuperadmin(client, email);
  console.log(messages[outcome]);
  if (outcome !== "granted" && outcome !== "already") process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    // Le message seul : ni la clé ni la requête ne doivent s'afficher.
    console.error(error instanceof Error ? error.message : "Erreur inconnue");
    process.exit(1);
  });
}
