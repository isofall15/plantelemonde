// Journaux structurés (une ligne JSON par événement), avec masquage de ce qui ne doit jamais
// y entrer : adresses e-mail, jetons, mots de passe, clés.

const MASK = "[masqué]";

// Une propriété portant un de ces noms est masquée en entier, quelle que soit sa valeur.
const sensitiveKey =
  /pass(?:word|wd)?|mot_?de_?passe|secret|token|jeton|authorization|cookie|api_?key|apikey|otp|credential|signature|salt/i;

// Ordre important : les motifs précis d'abord.
const sensitiveText: readonly (readonly [RegExp, string])[] = [
  [/\beyJ[\w-]+\.[\w-]+\.[\w-]*/g, "[jeton]"],
  [/\bBearer\s+[^\s,;"']+/gi, "Bearer [jeton]"],
  [/\b(?:sb_(?:secret|publishable)|sbp)_[\w-]+/g, "[clé]"],
  [/([?&#](?:access_token|refresh_token|token|token_hash|code|apikey|key)=)[^&\s"']+/gi, `$1${MASK}`],
  [/(:\/\/)[^/\s:@]+:[^/\s@]+@/g, `$1${MASK}@`],
  [/[\p{L}\p{N}._%+-]+(?:@|%40)[\p{L}\p{N}.-]+\.\p{L}{2,}/gu, "[e-mail]"],
];

const MAX_DEPTH = 6;
const MAX_ITEMS = 50;
const MAX_TEXT = 4000;

function redactText(value: string): string {
  let text = value.length > MAX_TEXT ? `${value.slice(0, MAX_TEXT)}…` : value;
  for (const [pattern, replacement] of sensitiveText) text = text.replace(pattern, replacement);
  return text;
}

/** Copie d'une valeur, propre à écrire dans un journal. */
export function redact(value: unknown): unknown {
  return visit(value, 0, new WeakSet());
}

function visit(value: unknown, depth: number, seen: WeakSet<object>): unknown {
  if (typeof value === "string") return redactText(value);
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "function" || typeof value === "symbol") return `[${typeof value}]`;
  if (typeof value !== "object" || value === null) return value;

  if (seen.has(value)) return "[circulaire]";
  if (depth >= MAX_DEPTH) return "[trop profond]";
  seen.add(value);

  try {
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
    if (Array.isArray(value)) return value.slice(0, MAX_ITEMS).map((item) => visit(item, depth + 1, seen));

    const source: Record<string, unknown> =
      value instanceof Error
        ? // Les propriétés d'une Error ne sont pas énumérables : on les nomme.
          { ...value, name: value.name, message: value.message, stack: value.stack, cause: value.cause }
        : value instanceof Headers || value instanceof Map || value instanceof URLSearchParams
          ? Object.fromEntries(value as Iterable<[string, unknown]>)
          : (value as Record<string, unknown>);

    const clean: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(source).slice(0, MAX_ITEMS)) {
      if (item === undefined) continue;
      clean[key] = sensitiveKey.test(key) ? MASK : visit(item, depth + 1, seen);
    }
    return clean;
  } finally {
    // Seuls les cycles sont coupés : un même objet cité deux fois est écrit deux fois.
    seen.delete(value);
  }
}

type Level = "info" | "warn" | "error";

function write(level: Level, event: string, context: Record<string, unknown>) {
  const details = redact(context) as Record<string, unknown>;
  const line = JSON.stringify({ ...details, level, time: new Date().toISOString(), event });
  console[level](line);
}

/**
 * `event` est un nom stable, comme `api.unexpected_error` ; tout ce qui varie va dans `context`.
 */
export const logger = {
  info: (event: string, context: Record<string, unknown> = {}) => write("info", event, context),
  warn: (event: string, context: Record<string, unknown> = {}) => write("warn", event, context),
  error: (event: string, context: Record<string, unknown> = {}) => write("error", event, context),
};
