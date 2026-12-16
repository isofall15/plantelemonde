import "server-only";

import { AppError } from "./errors";

export type UploadRule = {
  /** Nom de la partie qui porte le fichier. */
  readonly field: string;
  readonly maxBytes: number;
  readonly required: boolean;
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
 * Lit un envoi `multipart/form-data` de deux parties au plus : `data`, les champs en JSON, et le
 * fichier. Toute autre partie est refusée. Le contenu du fichier n'est pas examiné ici.
 */
export async function readMultipart(
  request: Request,
  rule: UploadRule,
  maxDataBytes: number,
): Promise<{ data: string; file: Uint8Array | null }> {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.split(";", 1)[0]?.trim().toLowerCase() !== "multipart/form-data") {
    throw new AppError("UNSUPPORTED_MEDIA_TYPE");
  }

  const bytes = await readUpTo(request, rule.maxBytes + maxDataBytes + ENVELOPE_BYTES);

  let form: FormData;
  try {
    form = await new Response(bytes, { headers: { "content-type": contentType } }).formData();
  } catch {
    throw malformed();
  }

  const names = [...form.keys()];
  if (names.some((name) => name !== DATA_FIELD && name !== rule.field)) throw malformed();
  if (new Set(names).size !== names.length) throw malformed();

  const data = form.get(DATA_FIELD);
  if (typeof data !== "string") throw malformed();
  if (new TextEncoder().encode(data).byteLength > maxDataBytes) throw new AppError("PAYLOAD_TOO_LARGE");

  const entry = form.get(rule.field);
  if (entry === null && !rule.required) return { data, file: null };
  if (entry === null || typeof entry === "string") {
    throw new AppError("VALIDATION_FAILED", { fields: [rule.field] });
  }
  if (entry.size > rule.maxBytes) throw new AppError("PAYLOAD_TOO_LARGE");

  return { data, file: new Uint8Array(await entry.arrayBuffer()) };
}
