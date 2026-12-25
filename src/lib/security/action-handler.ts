import "server-only";

import { headers as requestHeaders } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import type { z } from "zod";

import type { AuditAction } from "@/constants/audit";
import type { CurrentUser } from "@/lib/auth/current-user";
import { requireUser } from "@/lib/auth/guards";
import { assertRecentAuth } from "@/services/admin/reauth";

import { recordAudit } from "./audit";
import { requireRoleFor } from "./denied";
import { AppError, toPublicError, type PublicError } from "./errors";
import { logger } from "./logger";
import { isSameOrigin } from "./origin";
import { enforceRateLimit } from "./rate-limit";
import { serverActions, type ActionPolicy } from "./route-policy";

export type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: PublicError; requestId: string };

type ActionContext<S extends z.ZodType, U> = {
  input: z.output<S>;
  /** La personne connectée sur une action `auth: "user"`, `null` ailleurs. */
  user: U;
  requestId: string;
  headers: Headers;
};

type ActionOptions<K, S extends z.ZodType> = {
  /** Clé de l'action dans route-policy.ts : elle donne l'accès, les rôles et la limite de débit. */
  action: K;
  /** Obligatoire : les arguments d'une action serveur viennent du navigateur. */
  schema: S;
  audit?: { action: AuditAction; entity: string };
};

type UserFor<P> = P extends { auth: "user" } ? CurrentUser : null;

/**
 * Une action serveur utilisable des deux façons de React : `action(valeurs)`, ou
 * `useActionState(action, …)`, qui passe l'état précédent puis le `FormData`.
 */
type Action<T> = {
  (input: unknown): Promise<ActionResult<T>>;
  (previous: unknown, formData: FormData): Promise<ActionResult<T>>;
};

/** Un `FormData` en objet. Un champ répété donne un tableau. */
function fromFormData(form: FormData): Record<string, unknown> {
  const values = new Map<string, unknown>();
  for (const key of new Set(form.keys())) {
    // Les champs `$ACTION_…` sont ajoutés par React.
    if (key.startsWith("$ACTION_")) continue;
    const all = form.getAll(key);
    values.set(key, all.length === 1 ? all[0] : all);
  }
  return Object.fromEntries(values);
}

/** Fabrique `withAction` pour un registre donné (voir `createWithApi`). */
export function createWithAction<R extends Record<string, ActionPolicy>>(registry: R) {
  return function withAction<K extends keyof R & string, S extends z.ZodType, T>(
    options: ActionOptions<K, S>,
    handler: (context: ActionContext<S, UserFor<R[K]>>) => Promise<{ data: T; entityId?: string | null }>,
  ): Action<T> {
    const name = options.action;
    const policy: ActionPolicy | undefined = Object.hasOwn(registry, name) ? registry[name] : undefined;

    const run = async (first: unknown, second?: unknown): Promise<ActionResult<T>> => {
      const requestId = crypto.randomUUID();
      try {
        if (!policy) throw new AppError("FORBIDDEN", { message: "action absente du registre" });

        // Une action serveur est toujours un POST : même contrôle d'origine qu'une route.
        const headers = new Headers(await requestHeaders());
        if (!isSameOrigin(headers)) throw new AppError("INVALID_ORIGIN");

        let user: CurrentUser | null = null;
        if (policy.auth === "user") {
          user = policy.roles ? await requireRoleFor(policy.roles, name, headers) : await requireUser();
          if (policy.recentAuth) await assertRecentAuth(user);
        }

        await enforceRateLimit(policy.rateLimit, { scope: name, headers, userId: user?.id ?? null });

        const raw = second instanceof FormData ? second : first;
        const parsed = options.schema.safeParse(raw instanceof FormData ? fromFormData(raw) : raw);
        if (!parsed.success) {
          const fields = parsed.error.issues.map((issue) => issue.path.map(String).join("."));
          throw new AppError("VALIDATION_FAILED", { fields: [...new Set(fields)] });
        }

        const result = await handler({
          input: parsed.data as z.output<S>,
          user: user as UserFor<R[K]>,
          requestId,
          headers,
        });

        if (options.audit) {
          await recordAudit({
            ...options.audit,
            entityId: result.entityId ?? null,
            actorId: user?.id ?? null,
            headers,
            metadata: { requestId },
          });
        }

        return { ok: true, data: result.data };
      } catch (error) {
        unstable_rethrow(error);
        const known = error instanceof AppError ? error : new AppError("INTERNAL", { cause: error });
        if (known.status >= 500) logger.error("action.error", { requestId, action: name, code: known.code, error });
        return { ok: false, error: toPublicError(known), requestId };
      }
    };

    return run as Action<T>;
  };
}

/**
 * Enveloppe obligatoire de toute action serveur : une action est un point d'entrée public,
 * appelable par n'importe qui, même si aucune page ne l'affiche.
 *
 *   export const updateProfile = withAction(
 *     { action: "profile.update", schema: profileSchema },
 *     async ({ user, input }) => ({ data: await saveProfile(user, input) }),
 *   );
 */
export const withAction = createWithAction(serverActions);
