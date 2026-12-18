// Ce que les routes de la carte répondent. Les longues listes sont des tableaux : sur une
// connexion faible, répéter des noms de champs trois cents fois se paie.

/** Une emprise : ouest, sud, est, nord, en degrés. */
export type Box = readonly [west: number, south: number, east: number, north: number];

/** Un arbre approuvé, à sa position publique. */
export type TreePoint = readonly [id: string, longitude: number, latitude: number];

/** Un groupe d'arbres voisins, au milieu d'eux. */
export type TreeCell = readonly [longitude: number, latitude: number, trees: number];

export type LatestTree = readonly [
  id: string,
  treeType: number,
  other: string | null,
  country: string,
  city: string | null,
  plantedOn: string,
];

/** Ce qu'il y a dans une emprise. `total` compte les arbres, même au-delà de ce qui est renvoyé. */
export type MapView =
  | { mode: "points"; total: number; items: readonly TreePoint[]; latest: readonly LatestTree[] }
  | { mode: "cells"; total: number; items: readonly TreeCell[]; latest: readonly LatestTree[] };

/** La fiche d'un arbre, chargée à l'ouverture. */
export type MapTree = {
  id: string;
  treeType: number;
  other: string | null;
  country: string;
  city: string | null;
  plantedOn: string;
  message: string | null;
  /** Prénom et nom. Absent si le compte est suspendu ou supprimé. */
  planter: string | null;
  /** Mène au profil public du planteur : absent quand `planter` l'est, ou quand il n'a pas de nom. */
  planterId: string | null;
  photo: { src: string; width: number; height: number } | null;
};

/** Une ville où des arbres ont déjà été plantés. */
export type CityMatch = readonly [city: string, country: string, longitude: number, latitude: number];

/** Un lieu trouvé par le service de géocodage. */
export type Place = { name: string; box: Box };

/** Un endroit où amener la carte : une emprise à cadrer, ou un point à centrer. */
export type MapTarget =
  | { kind: "box"; box: Box }
  | { kind: "point"; latitude: number; longitude: number; zoom: number };

/** Un ordre donné à la carte. `id` change à chaque ordre : deux ordres identiques s'exécutent deux fois. */
export type MapCommand = { id: number } & (MapTarget | { kind: "zoom"; delta: 1 | -1 });
