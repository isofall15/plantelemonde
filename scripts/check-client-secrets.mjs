// Aucun secret du serveur dans ce que le navigateur télécharge (`npm run check:client-secrets`, après
// le build). Cherche, dans les fichiers servis, la valeur des variables secrètes de l'environnement,
// les clés secrètes de Supabase et les jetons au rôle `service_role`. Seuls le fichier et le type
// sont affichés, jamais la valeur.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/** Les variables de .env.example que le navigateur ne doit jamais recevoir. */
export const secretNames = [
  "SUPABASE_SERVICE_ROLE_KEY",
  "IP_HASH_SALT",
  "TURNSTILE_SECRET_KEY",
  "SASPAY_SECRET_KEY",
  "SASPAY_WEBHOOK_SECRET_HASH",
  "EMAIL_API_KEY",
  "CRON_SECRET",
];

// En deçà, une valeur de remplissage se retrouverait par hasard dans un script.
const MIN_LENGTH = 8;

function isServiceRoleToken(token) {
  try {
    return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8")).role === "service_role";
  } catch {
    return false;
  }
}

/** Ce qui, dans un fichier servi, n'aurait jamais dû y être. */
export function findLeaks(content, env) {
  const leaks = secretNames.filter((name) => {
    const value = env[name]?.trim();
    return value !== undefined && value.length >= MIN_LENGTH && content.includes(value);
  });
  if (/\bsb_secret_[\w-]{16,}/.test(content)) leaks.push("clé secrète Supabase");
  if ((content.match(/\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/g) ?? []).some(isServiceRoleToken)) {
    leaks.push("jeton au rôle service_role");
  }
  return leaks;
}

function filesUnder(directory) {
  return readdirSync(directory, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
}

function main() {
  // Ce que le navigateur peut demander : les fichiers du build et le dossier public.
  const files = [...filesUnder(".next/static"), ...filesUnder("public")];
  if (!files.some((file) => file.endsWith(".js"))) {
    console.error("check:client-secrets : aucun script à lire. Lancez d'abord le build.");
    process.exit(1);
  }
  const findings = files.flatMap((file) => findLeaks(readFileSync(file, "utf8"), process.env).map((leak) => `${file}  ${leak}`));
  if (findings.length > 0) {
    console.error(`check:client-secrets : ${findings.length} fuite(s)\n${findings.join("\n")}`);
    process.exit(1);
  }
  console.log(`check:client-secrets : aucun secret dans les ${files.length} fichiers servis au navigateur.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
