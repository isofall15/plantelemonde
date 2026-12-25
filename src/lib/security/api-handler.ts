import "server-only";

import { createHash } from "node:crypto";

import { unstable_rethrow } from "next/navigation";
import type { z } from "zod";

import type { AuditAction } from "@/constants/audit";
import { OWNER_HEADER } from "@/constants/offline";
import type { CurrentUser } from "@/lib/auth/current-user";
import { requireUser } from "@/lib/auth/guards";
import { assertRecentAuth } from "@/services/admin/reauth";

import { recordAudit } from "./audit";
import { isScheduledCall } from "./cron";
import { requireRoleFor } from "./denied";
import { AppError, toPublicError } from "./errors";
import { logger } from "./logger";
import { readMultipart, type UploadRule } from "./multipart";
import { isSameOrigin } from "./origin";
import { enforceRateLimit } from "./rate-limit";
import { apiRoutes, type ApiPolicy } from "./route-policy";

const MAX_BODY_BYTES = 100 * 1024;
const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);

type Schemas = { body?: z.ZodType; query?: z.ZodType; params?: z.ZodType };

type Parsed<S extends Schemas, Part extends keyof Schemas> =
  S[Part] extends z.ZodType ? z.output<S[Part]> : undefined;

type FileFor<F> = F extends { required: true } ? Uint8Array : F extends UploadRule ? Uint8Array | null : undefined;

export type ApiContext<S extends Schemas, U, F = undefined> = {
  request: Request;
  requestId: string;
  /** La personne connectée sur une route `auth: "user"`, `null` ailleurs. */
  user: U;
  body: Parsed<S, "body">;
  query: Parsed<S, "query">;
  params: Parsed<S, "params">;
  /** Le fichier reçu, sur une route qui déclare `upload`. */
  file: FileFor<F>;
  /** Les fichiers reçus, sur une route dont `upload` en admet plusieurs ; vide sinon. */
  files: Uint8Array[];
};

export type ApiResult = {
  data: unknown;
  status?: number;
  /** Identifiant de l'objet touché, pour le journal d'audit. */
  entityId?: string | null;
  /**
   * Durée pendant laquelle la réponse peut être gardée en cache, en secondes. Sans effet hors
   * d'un GET public : tout le reste est en `no-store`.
   */
  maxAgeSeconds?: number;
  /**
   * Réponse que le CDN garde `seconds`, puis sert périmée `staleSeconds` le temps de la rafraîchir.
   * Le navigateur, lui, redemande à chaque fois. Sans effet hors d'un GET public.
   */
  sharedCache?: { seconds: number; staleSeconds: number };
  /**
   * Une réponse qui n'est pas du JSON (une image), rendue telle quelle. Tous les contrôles
   * précédents se sont appliqués ; `data`, `status` et les réglages de cache sont alors ignorés.
   */
  response?: Response;
};

type ApiOptions<K, S extends Schemas, F> = {
  /** Clé de la route dans route-policy.ts : elle donne la méthode, l'accès, les rôles et la limite de débit. */
  route: K;
  /** Ce qui n'a pas de schéma n'est pas lu : le handler reçoit `undefined`. */
  schema?: S;
  /**
   * Corps `multipart/form-data` au lieu de JSON : les champs en JSON dans la partie `data`, validés
   * par `schema.body`, et un fichier. Le contenu du fichier est à vérifier par le service.
   */
  upload?: F;
  /** À renseigner pour toute action sensible. */
  audit?: { action: AuditAction; entity: string };
  /** Obligatoire sur une route `auth: "webhook"`, à la place de la session. */
  verifySignature?: (rawBody: string, headers: Headers) => boolean | Promise<boolean>;
};

type UserFor<P> = P extends { auth: "user" } ? CurrentUser : null;

type RouteContext = { params: Promise<Record<string, string | string[] | undefined>> };

function jsonResponse(body: object, status: number, requestId: string, headers: Record<string, string> = {}) {
  return Response.json(
    { ...body, requestId },
    { status, headers: { "Cache-Control": "no-store", "X-Request-Id": requestId, ...headers } },
  );
}

function cacheHeaders(result: ApiResult, policy: ApiPolicy, method: string): Record<string, string> {
  if (policy.auth !== "public" || method !== "GET") return {};
  if (result.sharedCache) {
    const { seconds, staleSeconds } = result.sharedCache;
    return { "Cache-Control": `public, max-age=0, s-maxage=${seconds}, stale-while-revalidate=${staleSeconds}` };
  }
  return result.maxAgeSeconds === undefined ? {} : { "Cache-Control": `public, max-age=${result.maxAgeSeconds}` };
}

/** Faible (`W/`) : elle porte sur les données, pas sur `requestId`, propre à chaque réponse. */
const entityTag = (data: unknown) =>
  `W/"${createHash("sha256").update(JSON.stringify(data) ?? "").digest("hex").slice(0, 32)}"`;

const matchesTag = (header: string | null, tag: string) => header?.split(",").some((value) => value.trim() === tag) ?? false;

function errorResponse(error: unknown, requestId: string, route: string, method: string): Response {
  const known = error instanceof AppError ? error : new AppError("INTERNAL", { cause: error });
  if (known.status >= 500) logger.error("api.error", { requestId, route, code: known.code, error });

  const headers: Record<string, string> = {};
  if (known.code === "METHOD_NOT_ALLOWED") headers.Allow = method;
  if (known.retryAfterSeconds !== undefined) headers["Retry-After"] = String(known.retryAfterSeconds);

  return jsonResponse({ error: toPublicError(known) }, known.status, requestId, headers);
}

async function readBody(request: Request): Promise<string> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) throw new AppError("PAYLOAD_TOO_LARGE");

  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) throw new AppError("PAYLOAD_TOO_LARGE");
  return text;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError("VALIDATION_FAILED", { fields: ["body"] });
  }
}

/** Les paramètres d'URL, en objet. Une clé répétée donne un tableau. */
function readQuery(url: string): Record<string, string | string[]> {
  const query = new Map<string, string | string[]>();
  for (const [key, value] of new URL(url).searchParams) {
    const previous = query.get(key);
    query.set(key, previous === undefined ? value : [...[previous].flat(), value]);
  }
  return Object.fromEntries(query);
}

function validate(part: keyof Schemas, schema: z.ZodType | undefined, value: unknown): unknown {
  if (!schema) return undefined;

  const result = schema.safeParse(value);
  if (result.success) return result.data;

  const fields = result.error.issues.map((issue) => [part, ...issue.path].map(String).join("."));
  throw new AppError("VALIDATION_FAILED", { fields: [...new Set(fields)] });
}

/**
 * Fabrique `withApi` pour un registre donné. L'application utilise `withApi`, lié au registre
 * de route-policy.ts ; les tests en fabriquent un avec leurs propres routes.
 */
export function createWithApi<R extends Record<string, ApiPolicy>>(registry: R) {
  return function withApi<
    K extends keyof R & string,
    S extends Schemas = Record<never, never>,
    const F extends UploadRule | undefined = undefined,
  >(
    options: ApiOptions<K, S, F>,
    handler: (context: ApiContext<S, UserFor<R[K]>, F>) => Promise<ApiResult>,
  ) {
    const { route } = options;
    const method = route.split(" ", 1)[0] ?? "";
    const policy: ApiPolicy | undefined = Object.hasOwn(registry, route) ? registry[route] : undefined;

    return async function handle(request: Request, context: RouteContext): Promise<Response> {
      const requestId = crypto.randomUUID();
      try {
        // Défaut = refus : une route qui n'est pas au registre ne s'exécute pas.
        if (!policy) throw new AppError("FORBIDDEN", { message: "route absente du registre" });

        // 1. Méthode. Next.js répond à HEAD avec le handler de GET.
        if (request.method !== method && !(method === "GET" && request.method === "HEAD")) {
          throw new AppError("METHOD_NOT_ALLOWED");
        }

        // 2. Origine. Un webhook vient d'un autre serveur : sa signature en tient lieu.
        if (policy.auth !== "webhook" && !safeMethods.has(request.method) && !isSameOrigin(request.headers)) {
          throw new AppError("INVALID_ORIGIN");
        }

        // 3 et 4. Identité, puis rôle.
        let user: CurrentUser | null = null;
        let rawBody: string | undefined;
        if (policy.auth === "user") {
          user = policy.roles ? await requireRoleFor(policy.roles, route, request.headers) : await requireUser();
          if (policy.recentAuth) await assertRecentAuth(user);
          // Un envoi gardé hors ligne dit à qui il appartient. L'en-tête ne choisit jamais le compte :
          // il permet seulement de refuser de l'attribuer à un autre.
          const owner = request.headers.get(OWNER_HEADER);
          if (owner !== null && owner !== user.id) throw new AppError("ACCOUNT_MISMATCH");
        } else if (policy.auth === "webhook") {
          rawBody = await readBody(request);
          const signed = await options.verifySignature?.(rawBody, request.headers);
          if (signed !== true) throw new AppError("UNAUTHENTICATED", { message: "signature de webhook refusée" });
        } else if (policy.auth === "cron" && !isScheduledCall(request.headers)) {
          throw new AppError("UNAUTHENTICATED", { message: "tâche planifiée : secret refusé" });
        }

        // 5. Limitation de débit.
        await enforceRateLimit(policy.rateLimit, { scope: route, headers: request.headers, userId: user?.id ?? null });

        // 6. Validation.
        let body: unknown;
        let file: Uint8Array | null | undefined;
        let files: Uint8Array[] = [];
        if (options.upload) {
          const parts = await readMultipart(request, options.upload, MAX_BODY_BYTES);
          body = validate("body", options.schema?.body, parseJson(parts.data));
          file = parts.file;
          files = parts.files ?? [];
        } else if (options.schema?.body) {
          if (rawBody === undefined) {
            const type = request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
            if (type !== "application/json") throw new AppError("UNSUPPORTED_MEDIA_TYPE");
            rawBody = await readBody(request);
          }
          body = validate("body", options.schema.body, parseJson(rawBody));
        }
        const params = validate("params", options.schema?.params, await context.params);
        const query = validate("query", options.schema?.query, readQuery(request.url));

        // 7. Exécution.
        const result = await handler({
          request,
          requestId,
          user: user as UserFor<R[K]>,
          body: body as Parsed<S, "body">,
          query: query as Parsed<S, "query">,
          params: params as Parsed<S, "params">,
          file: file as FileFor<F>,
          files,
        });

        if (options.audit) {
          await recordAudit({
            ...options.audit,
            entityId: result.entityId ?? null,
            actorId: user?.id ?? null,
            headers: request.headers,
            metadata: { requestId },
          });
        }

        // 8. Réponse. Une image porte ses propres en-têtes ; il ne lui manque que l'identifiant.
        if (result.response) {
          result.response.headers.set("X-Request-Id", requestId);
          return result.response;
        }

        // Une lecture publique gardée en cache porte l'empreinte de ses données : si le
        // navigateur les a déjà, rien n'est renvoyé.
        const cache = cacheHeaders(result, policy, method);
        const status = result.status ?? 200;
        if (status === 200 && cache["Cache-Control"]) {
          const tag = entityTag(result.data);
          if (matchesTag(request.headers.get("if-none-match"), tag)) {
            return new Response(null, { status: 304, headers: { ...cache, ETag: tag, "X-Request-Id": requestId } });
          }
          return jsonResponse({ data: result.data }, status, requestId, { ...cache, ETag: tag });
        }
        return jsonResponse({ data: result.data }, status, requestId, cache);
      } catch (error) {
        // redirect() et notFound() sont des exceptions de Next.js : elles lui reviennent.
        unstable_rethrow(error);
        return errorResponse(error, requestId, route, method);
      }
    };
  };
}

/**
 * Enveloppe obligatoire de toute route d'API.
 *
 *   export const POST = withApi(
 *     { route: "POST /api/plantations", schema: { body: declarationSchema } },
 *     async ({ user, body }) => ({ data: await declarePlantation(user, body), status: 201 }),
 *   );
 */
export const withApi = createWithApi(apiRoutes);
