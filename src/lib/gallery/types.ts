// Ce que la galerie et les profils publics montrent d'un arbre. Rien d'autre ne quitte le serveur.

import type { SocialCounts } from "@/lib/social/types";

export type CardPhoto = {
  /** Miniature (480 px de large au plus) : la source par défaut. */
  thumbnail: { src: string; width: number };
  /** Variante moyenne (960 px de large au plus), pour les écrans denses. */
  medium: { src: string; width: number };
  /** Dimensions de la miniature, pour réserver la place avant l'arrivée de l'image. */
  width: number;
  height: number;
  /** Couleur dominante, en fond pendant le chargement. */
  color: string | null;
};

export type CardPlanter = {
  id: string;
  name: string;
  avatar: string | null;
};

export type GalleryCard = {
  id: string;
  /** Le nom de l'espèce dans la langue demandée, ou le libellé écrit par la personne. */
  tree: string;
  country: string;
  city: string | null;
  plantedOn: string;
  /** Coupé à la fin d'un mot, avec « … » s'il a été raccourci. */
  message: string | null;
  planter: CardPlanter | null;
  photo: CardPhoto;
  /** Les compteurs réels, quand le réseau social est actif et qu'ils ont pu être lus. */
  social?: SocialCounts;
};

export type GalleryPage = {
  items: GalleryCard[];
  /** À renvoyer dans `cursor` pour la page suivante ; `null` sur la dernière. */
  nextCursor: string | null;
};

export type PublicProfile = {
  id: string;
  name: string;
  avatar: string | null;
  country: string | null;
  city: string | null;
  bio: string | null;
  /** Date d'inscription, `AAAA-MM-JJ`. */
  joinedOn: string;
  trees: number;
};

/** Un planteur mis en avant sur l'accueil. */
export type FeaturedPlanter = {
  id: string;
  /** Vide pour un compte sans nom : l'écran écrit alors « Un planteur ». */
  name: string;
  avatar: string | null;
  trees: number;
};
