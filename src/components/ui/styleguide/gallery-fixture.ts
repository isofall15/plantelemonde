import type { GalleryCard, GalleryPage, PublicProfile } from "@/lib/gallery/types";

// Arbres inventés, avec des images et des dates fixes, pour regarder la galerie et un profil remplis
// et les comparer d'une exécution à l'autre. Les images sont celles du dépôt : aucune requête externe.
const images = ["/images/styleguide/arbre.svg", "/images/decor/paysage.svg", "/images/decor/feuillage.svg"] as const;
const colors = ["#2e9e65", "#d9b24c", "#5b8c5a"] as const;

const awa = { id: "0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a21", name: "Awa Diatta", avatar: null } as const;

const longMessage =
  "Je plante cet arbre pour ma fille née ici, au bord du fleuve, afin qu’elle grandisse à son ombre et qu’elle plante à son tour, avec ses propres enfants, de quoi nourrir et protéger le village pour les générations à venir.";

const trees = [
  ["Baobab", "Kafountine", "Sénégal", "Pour ma fille."],
  ["Manguier", "Ziguinchor", "Sénégal", null],
  ["Anacardier", "Banjul", "Gambie", "Un cadeau pour mon père."],
  ["Neem", "Bamako", "Mali", longMessage],
  ["Palétuvier", "Diannah", "Sénégal", "La mangrove revient."],
  ["Fromager", "Conakry", "Guinée", null],
  ["Cocotier", "Kribi", "Cameroun", "Au bord de l’océan."],
  ["Chêne", "Rennes", "France", "Dans le jardin de mes grands-parents."],
  ["Dattier du désert", "Tamanrasset", "Algérie", null],
  ["Baobab", "Kaolack", "Sénégal", "Cent ans plus tard, il sera encore là."],
  ["Manguier", "Abidjan", "Côte d’Ivoire", null],
  ["Eucalyptus", "Antananarivo", "Madagascar", "Pour la forêt."],
] as const;

const cards: GalleryCard[] = trees.map(([tree, city, country, message], index) => ({
  id: `0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7${String(index + 1).padStart(3, "0")}`,
  tree,
  country,
  city,
  plantedOn: `2026-12-${String(12 - index).padStart(2, "0")}`,
  message,
  // Un arbre dont le planteur a supprimé son compte : sans nom, sans lien.
  planter: index === 5 ? null : { ...awa, name: index % 4 === 3 ? "Mamadou Diallo-Sow" : awa.name },
  photo: {
    thumbnail: { src: images[index % 3]!, width: 480 },
    medium: { src: images[index % 3]!, width: 960 },
    width: 480,
    height: 360,
    color: colors[index % 3]!,
  },
}));

/** Une première page de douze arbres, avec une suite. */
export const galleryFixture: GalleryPage = { items: cards, nextCursor: "WyIyMDI2LTEyLTAxIiwiMGI5YzNiNjItOGQ1YS00ZjRlLTlhNTUtNWQ5YjBjM2Y3YTExIl0" };

/**
 * Les arbres de l'aperçu du profil : un profil ne liste que ceux de la personne, donc les mêmes
 * douze cartes, toutes à son nom, sans suite à charger.
 */
export const profileTreesFixture: GalleryPage = { items: cards.map((card) => ({ ...card, planter: awa })), nextCursor: null };

export const profileFixture: PublicProfile = {
  id: awa.id,
  name: awa.name,
  avatar: null,
  country: "Sénégal",
  city: "Kafountine",
  bio: "Je plante des arbres à Kafountine, avec ma famille, depuis que la mangrove a reculé devant mes yeux.",
  joinedOn: "2026-11-02",
  trees: 12,
};
