// Registre de tous les points d'entrée du serveur. Ce qui n'y figure pas est refusé, à
// l'exécution par withApi et withAction, et avant cela par `npm run check:routes`.
//
// Ce fichier est aussi lu tel quel par scripts/check-routes.mjs : n'y mettre que des données,
// et aucun import autre que de types.

import type { RateLimitRule } from "@/services/security/rate-limit-store";
import type { Database } from "@/types/supabase";

export type AppRole = Database["public"]["Enums"]["app_role"];

/** Qui peut entrer. Sans `roles`, toute personne connectée dont le compte est actif. */
export type AccessRule =
  | { readonly auth: "public" }
  | { readonly auth: "user"; readonly roles?: readonly AppRole[] };

export type ApiPolicy = (AccessRule | { readonly auth: "webhook" }) & {
  readonly rateLimit: RateLimitRule;
};

export type ActionPolicy = AccessRule & { readonly rateLimit: RateLimitRule };

export const staffRoles = ["moderator", "admin", "superadmin"] as const satisfies readonly AppRole[];

/**
 * Routes d'API. Clé : la méthode, une espace, le chemin tel qu'il est sous src/app/.
 *
 *   "POST /api/plantations": { auth: "user", rateLimit: { max: 10, windowSeconds: 3600 } },
 *
 * `auth: "webhook"` n'est permis que sous /api/webhooks/, avec vérification de signature.
 */
export const apiRoutes = {} as const satisfies Record<string, ApiPolicy>;

/**
 * Actions serveur. Clé : le nom passé à withAction.
 *
 *   "profile.update": { auth: "user", rateLimit: { max: 20, windowSeconds: 600 } },
 */
export const serverActions = {} as const satisfies Record<string, ActionPolicy>;

/**
 * Zones privées. Clé : le chemin interne sous src/app/[locale]/, avant traduction de l'URL.
 * Tout ce qui est en dessous appartient à la zone.
 */
export const privateAreas = {
  "/dashboard": { auth: "user" },
  "/admin": { auth: "user", roles: staffRoles },
  "/planter": { auth: "user" },
} as const satisfies Record<`/${string}`, AccessRule>;

export type PrivateArea = keyof typeof privateAreas;
