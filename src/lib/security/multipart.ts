import "server-only";

import { AppError } from "./errors";

export type UploadRule = {
  /** Nom de la partie qui porte le fichier. */
  readonly field: string;
  /** Poids maximal d'un fichier. */
  readonly maxBytes: number;
  readonly required: boolean;
  /** Plusieurs fichiers sous le même nom, `maxFiles` au plus. Un seul si absent. */
  readonly maxFiles?: number;
};

/** Nom de la partie qui porte les champs, en JSON. */
const DATA_FIELD = "data";
/** Marge pour les frontières et les en-têtes des parties. */
const ENVELOPE_BYTES = 16 * 1024;

const malformed = () => new AppError("VALIDATION_FAILED", { fields: ["body"] });

/** Lit le corps en s'arrêtant dès qu'il dépasse la limite : l'en-tête Content-Length peut mentir, ou manquer. */
async function readUpTo(request: Request, limit: number): Promise<Uint8Array<ArrayBuffer>> {
  if (Number(request.headers.get("content-length") ?? 0) > limit) throw new AppError("PAYLOAD_TOO_LARGE");
  if (!request.body) return new Uint8Array();

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new AppError("PAYLOAD_TOO_LARGE");
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/**
 * Lit un envoi `multipart/form-data` : `data`, les champs en JSON, et le fichier (ou les fichiers,
 * avec `maxFiles`, rendus aussi dans `files`). Toute autre partie est refusée. Le contenu d'un
 * fichier n'est pas examiné ici.
 */
export async function readMultipart(
  request: Request,
  rule: UploadRule,
  maxDataBytes: number,
): Promise<{ data: string; file: Uint8Array | null; files?: Uint8Array[] }> {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.split(";", 1)[0]?.trim().toLowerCase() !== "multipart/form-data") {
    throw new AppError("UNSUPPORTED_MEDIA_TYPE");
  }

  const maxFiles = rule.maxFiles ?? 1;
  const bytes = await readUpTo(request, rule.maxBytes * maxFiles + maxDataBytes + ENVELOPE_BYTES);

  let form: FormData;
  try {
    form = await new Response(bytes, { headers: { "content-type": contentType } }).formData();
  } catch {
    throw malformed();
  }

  const names = [...form.keys()];
  if (names.some((name) => name !== DATA_FIELD && name !== rule.field)) throw malformed();
  const count = (name: string) => names.filter((candidate) => candidate === name).length;
  if (count(DATA_FIELD) > 1 || count(rule.field) > maxFiles) throw malformed();

  const data = form.get(DATA_FIELD);
  if (typeof data !== "string") throw malformed();
  if (new TextEncoder().encode(data).byteLength > maxDataBytes) throw new AppError("PAYLOAD_TOO_LARGE");

  const entries = form.getAll(rule.field);
  if (entries.length === 0 && rule.required) throw new AppError("VALIDATION_FAILED", { fields: [rule.field] });
  const files: Uint8Array[] = [];
  for (const entry of entries) {
    if (typeof entry === "string") throw new AppError("VALIDATION_FAILED", { fields: [rule.field] });
    if (entry.size > rule.maxBytes) throw new AppError("PAYLOAD_TOO_LARGE");
    files.push(new Uint8Array(await entry.arrayBuffer()));
  }

  return { data, file: files[0] ?? null, ...(rule.maxFiles ? { files } : {}) };
}
