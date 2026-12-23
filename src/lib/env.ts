import { z } from "zod";

// Ce module ne contient que des schémas et la lecture des variables publiques :
// il peut donc être importé partout. Les valeurs secrètes sont lues par `env.server.ts`.

// Dans un fichier .env, « CLE= » produit une chaîne vide : on la traite comme une absence.
const emptyAsUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

const text = z.string().trim().min(1);
const required = z.preprocess(emptyAsUndefined, text);
const requiredUrl = z.preprocess(emptyAsUndefined, z.url({ protocol: /^https?$/ }));
const optional = z.preprocess(emptyAsUndefined, text.optional());

export const publicEnvSchema = z.object({
  NEXT_PUBLIC_SITE_URL: requiredUrl,
  NEXT_PUBLIC_SUPABASE_URL: requiredUrl,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: required,
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: optional,
});

// Une variable facultative devient obligatoire dans le prompt qui l'utilise.
export const serverEnvSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: required,
  // Sans sel, l'empreinte d'une adresse IPv4 se retrouve en essayant toutes les adresses.
  IP_HASH_SALT: z.preprocess(emptyAsUndefined, z.string().trim().min(16)),
  TURNSTILE_SECRET_KEY: optional,
  SASPAY_SECRET_KEY: optional,
  // Secret de signature des webhooks, affiché une seule fois par SasPay.
  SASPAY_WEBHOOK_SECRET: optional,
  // Adresse de l'API : elle seule décide entre essais et argent réel. Vide : les essais.
  SASPAY_API_URL: optional,
  EMAIL_API_KEY: optional,
  EMAIL_FROM: optional,
  // Qui reçoit les messages du formulaire de contact. Vide : l'adresse affichée sur le site.
  CONTACT_NOTIFICATION_TO: optional,
  CRON_SECRET: optional,
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;
export type ServerEnv = z.infer<typeof serverEnvSchema>;

type RawEnv = Record<string, string | undefined>;

export function parseEnv<T extends z.ZodObject>(schema: T, source: RawEnv): z.infer<T> {
  const result = schema.safeParse(source);
  if (result.success) return result.data;

  // Le message ne cite que les noms des variables, jamais leurs valeurs.
  const lines = [...new Set(result.error.issues.map((issue) => String(issue.path[0])))].map(
    (key) => {
      const value = source[key];
      const missing = value === undefined || value.trim() === "";
      return `  - ${key} : ${missing ? "manquante" : "format invalide"}`;
    },
  );

  throw new Error(
    `Variables d'environnement manquantes ou invalides :\n${lines.join("\n")}\n` +
      "Consultez .env.example pour savoir où les renseigner.",
  );
}

export function getPublicEnv(): PublicEnv {
  // Accès littéraux obligatoires : Next.js n'intègre au bundle client que
  // les `process.env.NEXT_PUBLIC_*` écrits en toutes lettres.
  return parseEnv(publicEnvSchema, {
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
  });
}
