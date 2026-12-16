// Détection de secrets dans les fichiers suivis par Git (`npm run check:secrets`, exécuté en CI).
// Seuls le fichier, la ligne et le type de secret sont affichés, jamais la valeur trouvée.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const patterns = [
  { name: "clé privée", regex: /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/ },
  { name: "jeton GitHub", regex: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,})/ },
  { name: "clé d'accès AWS", regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "jeton JWT", regex: /\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/ },
  { name: "clé secrète Supabase", regex: /\bsb_secret_[\w-]{16,}/ },
  { name: "jeton d'accès Supabase", regex: /\bsbp_[a-f0-9]{40}\b/ },
  { name: "clé de paiement", regex: /\b(?:sk_live_[A-Za-z0-9]{16,}|FLWSECK-[A-Za-z0-9-]{16,})/ },
  { name: "clé Resend", regex: /\bre_[A-Za-z0-9]{8}_[A-Za-z0-9]{16,}/ },
  {
    name: "variable secrète renseignée en clair",
    regex:
      /^\s*(?:export\s+)?(?:SUPABASE_SERVICE_ROLE_KEY|TURNSTILE_SECRET_KEY|SASPAY_SECRET_KEY|SASPAY_WEBHOOK_SECRET_HASH|EMAIL_API_KEY|CRON_SECRET)[ \t]*=[ \t]*["']?[^\s"'#]/,
  },
];

export function scanText(text) {
  return text.split(/\r?\n/).flatMap((line, index) =>
    patterns
      .filter(({ regex }) => regex.test(line))
      .map(({ name }) => ({ line: index + 1, name })),
  );
}

export function isEnvFile(path) {
  const name = path.split(/[\\/]/).at(-1);
  return /^\.env(?:\..+)?$/.test(name) && name !== ".env.example";
}

function main() {
  const files = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
    .split("\0")
    .filter(Boolean);
  const findings = [];

  for (const file of files) {
    if (isEnvFile(file)) findings.push(`${file}  fichier d'environnement suivi par Git`);

    let content;
    try {
      content = readFileSync(file);
    } catch (error) {
      if (error.code === "ENOENT") continue; // supprimé localement, pas encore commité
      throw error;
    }
    if (content.includes(0)) continue; // fichier binaire

    for (const { line, name } of scanText(content.toString("utf8"))) {
      findings.push(`${file}:${line}  ${name}`);
    }
  }

  if (findings.length > 0) {
    console.error(`check:secrets : ${findings.length} secret(s) potentiel(s)\n${findings.join("\n")}`);
    process.exit(1);
  }
  console.log(`check:secrets : aucun secret détecté dans ${files.length} fichiers suivis.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
