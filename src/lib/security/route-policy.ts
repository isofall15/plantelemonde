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
  | {
      readonly auth: "user";
      readonly roles?: readonly AppRole[];
      /** Action sensible : le mot de passe doit avoir été confirmé depuis peu. */
      readonly recentAuth?: boolean;
    };

/** `webhook` : la signature tient lieu d'identité. `cron` : le secret de la tâche planifiée. */
export type ApiPolicy = (AccessRule | { readonly auth: "webhook" } | { readonly auth: "cron" }) & {
  readonly rateLimit: RateLimitRule;
};

export type ActionPolicy = AccessRule & { readonly rateLimit: RateLimitRule };

export const staffRoles = ["moderator", "admin", "superadmin"] as const satisfies readonly AppRole[];
/** Comptes et rôles : la modération n'y touche pas. */
export const adminRoles = ["admin", "superadmin"] as const satisfies readonly AppRole[];

/**
 * Routes d'API. Clé : la méthode, une espace, le chemin tel qu'il est sous src/app/.
 *
 *   "POST /api/plantations": { auth: "user", rateLimit: { max: 10, windowSeconds: 3600 } },
 *
 * `auth: "webhook"` n'est permis que sous /api/webhooks/, avec vérification de signature.
 */
export const apiRoutes = {
  // État de connexion affiché par l'en-tête des pages statiques.
  "GET /api/auth/session": { auth: "public", rateLimit: { max: 300, windowSeconds: 600 } },

  // Déclarations de la personne connectée. Les limites valent aussi par adresse IP, que se
  // partagent les abonnés d'un même opérateur mobile : elles laissent passer une file d'envois
  // accumulée hors ligne. La limite d'arbres par jour est ailleurs : src/constants/limits.ts.
  "GET /api/plantations": { auth: "user", rateLimit: { max: 300, windowSeconds: 600 } },
  "POST /api/plantations": { auth: "user", rateLimit: { max: 120, windowSeconds: 600 } },
  "GET /api/plantations/[id]": { auth: "user", rateLimit: { max: 300, windowSeconds: 600 } },
  "PATCH /api/plantations/[id]": { auth: "user", rateLimit: { max: 60, windowSeconds: 600 } },
  "DELETE /api/plantations/[id]": { auth: "user", rateLimit: { max: 60, windowSeconds: 600 } },
  "POST /api/plantations/[id]/resubmit": { auth: "user", rateLimit: { max: 60, windowSeconds: 600 } },
  "POST /api/plantations/[id]/moderation": {
    auth: "user",
    roles: staffRoles,
    rateLimit: { max: 600, windowSeconds: 600 },
  },

  // Photo de profil de la personne connectée. Le bucket est public : seul ce chemin y écrit.
  "PUT /api/profile/avatar": { auth: "user", rateLimit: { max: 30, windowSeconds: 600 } },
  "DELETE /api/profile/avatar": { auth: "user", rateLimit: { max: 30, windowSeconds: 600 } },

  // Listes du formulaire « Planter un arbre » : publiques, et gardées une heure par le navigateur.
  "GET /api/references/tree-types": { auth: "public", rateLimit: { max: 300, windowSeconds: 600 } },
  "GET /api/references/countries": { auth: "public", rateLimit: { max: 300, windowSeconds: 600 } },
  // Pays proposé d'après la position du téléphone.
  "POST /api/references/country-at": { auth: "user", rateLimit: { max: 120, windowSeconds: 600 } },

  // Carte mondiale : une requête par mouvement de la carte, une fiche par arbre ouvert. La
  // recherche d’un lieu est en plus limitée à une requête par seconde pour tout le site.
  "GET /api/map/plantations": { auth: "public", rateLimit: { max: 900, windowSeconds: 600 } },
  "GET /api/map/plantations/[id]": { auth: "public", rateLimit: { max: 300, windowSeconds: 600 } },
  "GET /api/map/cities": { auth: "public", rateLimit: { max: 300, windowSeconds: 600 } },
  "GET /api/map/places": { auth: "public", rateLimit: { max: 30, windowSeconds: 600 } },

  // Galerie et liste d'arbres d'un profil : une requête par filtre changé ou par « Voir plus ».
  "GET /api/gallery": { auth: "public", rateLimit: { max: 600, windowSeconds: 600 } },

  // Chiffres clés du compteur mondial, relus chaque minute par la page des statistiques.
  "GET /api/statistics/summary": { auth: "public", rateLimit: { max: 300, windowSeconds: 600 } },
  // Relu chaque minute par la page ouverte : beaucoup de téléphones partagent une adresse.
  "GET /api/statistics/podium": { auth: "public", rateLimit: { max: 600, windowSeconds: 600 } },

  // Une page vue, signalée par le navigateur (D-140). La limite, par adresse IP, est large : elle est
  // partagée par les abonnés d'un même opérateur mobile.
  "POST /api/visits": { auth: "public", rateLimit: { max: 3000, windowSeconds: 600 } },

  // Les images montrées quand un lien est partagé : dessinées à partir de ce que la page publique
  // dit déjà. Les réseaux sociaux les lisent sans compte, puis les gardent.
  "GET /api/og/[kind]/[key]": { auth: "public", rateLimit: { max: 600, windowSeconds: 600 } },

  // Réseau social. Les limites valent aussi par adresse IP, partagée par les abonnés d'un même
  // opérateur mobile. Les plafonds par personne et par heure sont en base (add_comment, file_report).
  "GET /api/comments": { auth: "public", rateLimit: { max: 600, windowSeconds: 600 } },
  "POST /api/comments": { auth: "user", rateLimit: { max: 30, windowSeconds: 600 } },
  "DELETE /api/comments/[id]": { auth: "user", rateLimit: { max: 60, windowSeconds: 600 } },
  "GET /api/reactions": { auth: "user", rateLimit: { max: 600, windowSeconds: 600 } },
  "POST /api/reactions": { auth: "user", rateLimit: { max: 120, windowSeconds: 600 } },
  "POST /api/reports": { auth: "user", rateLimit: { max: 20, windowSeconds: 3600 } },
  // La cloche : une lecture à l'arrivée, puis à chaque signal ou, à défaut, toutes les deux minutes.
  "GET /api/notifications/unread": { auth: "user", rateLimit: { max: 300, windowSeconds: 600 } },

  // Messagerie. Les plafonds par personne (10 messages par minute, 200 par jour, 10 nouvelles
  // conversations par jour) sont en base (send_message, start_conversation). Une conversation ouverte
  // se relit toutes les 15 secondes sans temps réel.
  "GET /api/conversations": { auth: "user", rateLimit: { max: 300, windowSeconds: 600 } },
  "POST /api/conversations": { auth: "user", rateLimit: { max: 40, windowSeconds: 3600 } },
  "GET /api/conversations/[id]": { auth: "user", rateLimit: { max: 600, windowSeconds: 600 } },
  "POST /api/conversations/[id]": { auth: "user", rateLimit: { max: 300, windowSeconds: 600 } },
  "POST /api/conversations/[id]/messages": { auth: "user", rateLimit: { max: 150, windowSeconds: 600 } },
  "GET /api/conversations/[id]/keys": { auth: "user", rateLimit: { max: 600, windowSeconds: 600 } },
  // Chiffrement : sa clé se lit à l'arrivée dans l'espace personnel, et se crée rarement (la base
  // n'en accepte que cinq par jour).
  "GET /api/messaging/key": { auth: "user", rateLimit: { max: 300, windowSeconds: 600 } },
  "POST /api/messaging/key": { auth: "user", rateLimit: { max: 20, windowSeconds: 3600 } },
  "POST /api/messaging/key/confirm": { auth: "user", rateLimit: { max: 30, windowSeconds: 600 } },
  "POST /api/blocks": { auth: "user", rateLimit: { max: 30, windowSeconds: 600 } },

  // Dons. Ouverts aux visiteurs, derrière l'anti-robot ; la limite par adresse e-mail est dans
  // src/constants/limits.ts. Le suivi d'un don demande son lien signé ou le compte du donateur.
  "POST /api/donations": { auth: "public", rateLimit: { max: 20, windowSeconds: 3600 } },
  // Nom et adresse de la personne connectée, rien pour un visiteur.
  "GET /api/donations/donor": { auth: "public", rateLimit: { max: 300, windowSeconds: 600 } },
  "GET /api/donations/status": { auth: "public", rateLimit: { max: 300, windowSeconds: 600 } },
  // Appelé par SasPay : sa signature tient lieu d'identité.
  "POST /api/webhooks/saspay": { auth: "webhook", rateLimit: { max: 600, windowSeconds: 600 } },

  // Boutiques. La propriété et les conditions d'ouverture sont vérifiées dans les services et par
  // la RLS. Cinq boutiques au plus par personne (en base).
  "POST /api/shops": { auth: "user", rateLimit: { max: 20, windowSeconds: 3600 } },
  "PATCH /api/shops/[id]": { auth: "user", rateLimit: { max: 30, windowSeconds: 600 } },
  "POST /api/shops/[id]/close": { auth: "user", rateLimit: { max: 10, windowSeconds: 3600 } },
  // Ouvrir une page de paiement, puis suivre son résultat.
  "POST /api/shops/[id]/subscription": { auth: "user", rateLimit: { max: 10, windowSeconds: 3600 } },
  "GET /api/shops/[id]/subscription": { auth: "user", rateLimit: { max: 300, windowSeconds: 600 } },
  // Marketplace. La liste est publique ; publier, corriger et retirer demandent d'être le
  // propriétaire d'une boutique ouverte (services et RLS). Quinze produits au plus par boutique (en
  // base). Le clic vers WhatsApp est compté sans savoir qui clique.
  "GET /api/products": { auth: "public", rateLimit: { max: 600, windowSeconds: 600 } },
  "POST /api/products": { auth: "user", rateLimit: { max: 40, windowSeconds: 3600 } },
  "PATCH /api/products/[id]": { auth: "user", rateLimit: { max: 60, windowSeconds: 600 } },
  "DELETE /api/products/[id]": { auth: "user", rateLimit: { max: 60, windowSeconds: 600 } },
  "POST /api/products/[id]/whatsapp-click": { auth: "public", rateLimit: { max: 60, windowSeconds: 600 } },
  // Expirations et rappels, une fois par jour (vercel.json).
  "GET /api/cron/subscriptions": { auth: "cron", rateLimit: { max: 10, windowSeconds: 600 } },

  // Administration. Le logo d'un partenaire, et les exports CSV (POST : ils sont inscrits au journal).
  "PUT /api/admin/partners/[id]/logo": { auth: "user", roles: adminRoles, rateLimit: { max: 30, windowSeconds: 600 } },
  "POST /api/admin/exports/plantations": { auth: "user", roles: adminRoles, rateLimit: { max: 10, windowSeconds: 600 } },
  "POST /api/admin/exports/donations": {
    auth: "user",
    roles: adminRoles,
    recentAuth: true,
    rateLimit: { max: 10, windowSeconds: 600 },
  },
  "POST /api/admin/exports/subscriptions": {
    auth: "user",
    roles: adminRoles,
    recentAuth: true,
    rateLimit: { max: 10, windowSeconds: 600 },
  },
  "POST /api/admin/exports/transactions": {
    auth: "user",
    roles: adminRoles,
    recentAuth: true,
    rateLimit: { max: 10, windowSeconds: 600 },
  },
} as const satisfies Record<string, ApiPolicy>;

/**
 * Actions serveur. Clé : le nom passé à withAction.
 *
 *   "profile.update": { auth: "user", rateLimit: { max: 20, windowSeconds: 600 } },
 */
export const serverActions = {
  // Limites par adresse IP. Celles par adresse e-mail sont dans src/services/auth/limits.ts.
  "auth.signUp": { auth: "public", rateLimit: { max: 10, windowSeconds: 3600 } },
  "auth.verifyCode": { auth: "public", rateLimit: { max: 30, windowSeconds: 600, blockSeconds: 600 } },
  "auth.resendCode": { auth: "public", rateLimit: { max: 10, windowSeconds: 3600 } },
  "auth.logIn": { auth: "public", rateLimit: { max: 30, windowSeconds: 900, blockSeconds: 900 } },
  // Public : un compte suspendu doit lui aussi pouvoir se déconnecter.
  "auth.logOut": { auth: "public", rateLimit: { max: 60, windowSeconds: 600 } },
  "auth.requestPasswordReset": { auth: "public", rateLimit: { max: 5, windowSeconds: 3600, blockSeconds: 3600 } },
  "auth.resetPassword": { auth: "public", rateLimit: { max: 15, windowSeconds: 900, blockSeconds: 900 } },
  "auth.changePassword": { auth: "user", rateLimit: { max: 10, windowSeconds: 900, blockSeconds: 900 } },
  "auth.logOutEverywhere": { auth: "user", rateLimit: { max: 10, windowSeconds: 900 } },

  // Formulaire de contact, ouvert aux visiteurs. La limite par adresse e-mail est dans
  // src/services/contact/send.ts.
  "contact.send": { auth: "public", rateLimit: { max: 10, windowSeconds: 3600 } },

  "profile.update": { auth: "user", rateLimit: { max: 30, windowSeconds: 600 } },
  "profile.deleteAccount": { auth: "user", rateLimit: { max: 10, windowSeconds: 900, blockSeconds: 900 } },

  "notifications.markRead": { auth: "user", rateLimit: { max: 120, windowSeconds: 600 } },
  "notifications.markAllRead": { auth: "user", rateLimit: { max: 60, windowSeconds: 600 } },

  // Le mot de passe confirmé vaut dix minutes (src/services/admin/reauth.ts).
  "admin.confirmIdentity": {
    auth: "user",
    roles: staffRoles,
    rateLimit: { max: 10, windowSeconds: 900, blockSeconds: 900 },
  },
  "admin.removePlantation": {
    auth: "user",
    roles: staffRoles,
    recentAuth: true,
    rateLimit: { max: 120, windowSeconds: 600 },
  },
  "admin.resolveReport": { auth: "user", roles: staffRoles, rateLimit: { max: 300, windowSeconds: 600 } },
  "admin.suspendAccount": { auth: "user", roles: adminRoles, rateLimit: { max: 60, windowSeconds: 600 } },
  "admin.reactivateAccount": { auth: "user", roles: adminRoles, rateLimit: { max: 60, windowSeconds: 600 } },
  // Qui peut donner ou retirer `admin` et `superadmin` se décide dans le service, puis en base.
  "admin.grantRole": { auth: "user", roles: adminRoles, recentAuth: true, rateLimit: { max: 60, windowSeconds: 600 } },
  "admin.revokeRole": { auth: "user", roles: adminRoles, recentAuth: true, rateLimit: { max: 60, windowSeconds: 600 } },

  // Modération des contenus publiés.
  "admin.setPhotoVisibility": { auth: "user", roles: staffRoles, rateLimit: { max: 300, windowSeconds: 600 } },
  "admin.moderateComment": { auth: "user", roles: staffRoles, rateLimit: { max: 300, windowSeconds: 600 } },
  "admin.deleteComment": {
    auth: "user",
    roles: staffRoles,
    recentAuth: true,
    rateLimit: { max: 120, windowSeconds: 600 },
  },

  // Marketplace.
  "admin.moderateShop": { auth: "user", roles: staffRoles, rateLimit: { max: 120, windowSeconds: 600 } },
  "admin.verifyShop": { auth: "user", roles: adminRoles, rateLimit: { max: 120, windowSeconds: 600 } },
  "admin.moderateProduct": { auth: "user", roles: staffRoles, rateLimit: { max: 300, windowSeconds: 600 } },
  "admin.rejectProduct": {
    auth: "user",
    roles: staffRoles,
    recentAuth: true,
    rateLimit: { max: 120, windowSeconds: 600 },
  },

  // Contenus des pages publiques.
  "admin.saveArticle": { auth: "user", roles: adminRoles, rateLimit: { max: 120, windowSeconds: 600 } },
  "admin.deleteArticle": {
    auth: "user",
    roles: adminRoles,
    recentAuth: true,
    rateLimit: { max: 60, windowSeconds: 600 },
  },
  "admin.saveTeamMember": { auth: "user", roles: adminRoles, rateLimit: { max: 120, windowSeconds: 600 } },
  "admin.deleteTeamMember": {
    auth: "user",
    roles: adminRoles,
    recentAuth: true,
    rateLimit: { max: 60, windowSeconds: 600 },
  },
  "admin.savePartner": { auth: "user", roles: adminRoles, rateLimit: { max: 120, windowSeconds: 600 } },
  "admin.savePageSection": { auth: "user", roles: adminRoles, rateLimit: { max: 60, windowSeconds: 600 } },
  "admin.saveCategory": { auth: "user", roles: adminRoles, rateLimit: { max: 120, windowSeconds: 600 } },

  // Finances et réglages.
  "admin.recordRefund": {
    auth: "user",
    roles: adminRoles,
    recentAuth: true,
    rateLimit: { max: 60, windowSeconds: 600 },
  },
  "admin.saveSetting": {
    auth: "user",
    roles: adminRoles,
    recentAuth: true,
    rateLimit: { max: 60, windowSeconds: 600 },
  },
} as const satisfies Record<string, ActionPolicy>;

/**
 * Zones privées. Clé : le chemin interne sous src/app/[locale]/, avant traduction de l'URL.
 * Tout ce qui est en dessous appartient à la zone.
 */
export const privateAreas = {
  "/dashboard": { auth: "user" },
  // Avant « /admin », qui les contient : une page appartient à la première zone qui la couvre.
  "/admin/utilisateurs": { auth: "user", roles: adminRoles },
  "/admin/contenus": { auth: "user", roles: adminRoles },
  "/admin/finances": { auth: "user", roles: adminRoles },
  "/admin/frequentation": { auth: "user", roles: adminRoles },
  "/admin/journal": { auth: "user", roles: adminRoles },
  "/admin/parametres": { auth: "user", roles: adminRoles },
  "/admin": { auth: "user", roles: staffRoles },
  "/planter": { auth: "user" },
} as const satisfies Record<`/${string}`, AccessRule>;

export type PrivateArea = keyof typeof privateAreas;
