// Réglages du mode hors ligne, communs au navigateur, au Service Worker et au serveur. Aucun
// import par alias ici : ce fichier est aussi lu par le script qui construit le Service Worker.

/**
 * En-tête par lequel un envoi dit à quel compte appartient l'arbre. Le serveur refuse si la
 * session est celle de quelqu'un d'autre : sur un téléphone partagé, un arbre gardé hors ligne ne
 * part jamais au nom d'une autre personne.
 */
export const OWNER_HEADER = "x-ptm-owner";

/** Message au Service Worker : « garde ces adresses pour plus tard ». */
export const WARM_MESSAGE = "PTM_WARM";

/** Étiquette de l'envoi différé confié au navigateur (Background Sync). */
export const SYNC_TAG = "ptm-outbox";

/** Au-delà, l'arbre n'est plus gardé : il faut d'abord envoyer les précédents. */
export const MAX_OFFLINE_DRAFTS = 20;

/** Après autant d'échecs de réseau, l'envoi attend que la personne appuie sur « Réessayer ». */
export const MAX_SEND_ATTEMPTS = 8;
export const RETRY_BASE_MS = 5_000;
export const RETRY_MAX_MS = 15 * 60_000;

/** Premier envoi, depuis le formulaire : passé ce délai, l'arbre est gardé pour plus tard. */
export const DIRECT_SEND_TIMEOUT_MS = 90_000;

/** Place libre sous laquelle la personne est prévenue. */
export const LOW_STORAGE_BYTES = 10 * 1024 * 1024;

const DAY = 24 * 60 * 60;

/** Plafonds des caches : un nombre d'entrées, une durée et, pour les images, un poids par fichier. */
export const cacheLimits = {
  static: { maxEntries: 200, maxAgeSeconds: 30 * DAY },
  page: { maxEntries: 40, maxAgeSeconds: 7 * DAY },
  api: { maxEntries: 60, maxAgeSeconds: DAY },
  reference: { maxEntries: 8, maxAgeSeconds: 30 * DAY },
  photo: { maxEntries: 60, maxAgeSeconds: 30 * DAY, maxBytes: 300 * 1024 },
  tile: { maxEntries: 150, maxAgeSeconds: 7 * DAY, maxBytes: 80 * 1024 },
} as const;

// Les textes que chaque écran envoie au navigateur : rien de plus, ils voyagent avec chaque page.
/** Sur toutes les pages : bandeau, mise à jour, envois en attente. */
export const SHELL_MESSAGES = ["offline.banner", "offline.update", "offline.sync"] as const;
/** Partout où le formulaire s'affiche : sa confirmation propose d'installer l'application. */
export const WIZARD_MESSAGES = ["offline.install", "plant"] as const;
