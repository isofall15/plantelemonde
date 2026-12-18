import type { HomeData } from "@/components/home/home-screen";
import type { Partner } from "@/lib/partners/types";

import { galleryFixture } from "./gallery-fixture";

// Partenaires, planteurs et chiffres inventés, pour regarder l'accueil et la page Partenaires remplis
// et les comparer d'une exécution à l'autre. Aucune requête externe.

const id = (index: number) => `5a1f0c2e-3b4d-4c6e-8f70-91a2b3c4d${String(index).padStart(3, "0")}`;

export const partnersFixture: Partner[] = (
  [
    ["Association Mangrove", "ngo", "Replante la mangrove avec les villages de la côte.", "/logos/globe-240.webp", "https://example.org"],
    ["Amis de la forêt", "ngo", "Protège les vieux arbres et forme les jeunes à leur entretien.", null, null],
    ["Coopérative du Fleuve", "organisation", "Des pépinières tenues par des femmes, au bord du fleuve.", null, "https://example.org"],
    ["Atelier Baobab", "organisation", "Fournit des plants et des outils aux planteurs.", null, null],
    ["École de Diannah", "school", "Chaque classe plante et arrose ses arbres.", null, "https://example.org"],
    ["Université du Sud", "school", "Suit la croissance des plantations avec ses étudiants.", null, null],
  ] as const
).map(([name, category, description, logo, website], index) => ({
  id: id(index + 1),
  name,
  category,
  description,
  logo,
  website,
}));

const planterNames = [
  "Awa Diatta",
  "Mamadou Diallo-Sow",
  "Fatou Sané",
  "Jean Mendy",
  "Aïssatou Ba",
  "Pierre Manga",
  "Mariama Coly",
  "Ousmane Goudiaby",
];

export const homeFixture: HomeData = {
  summary: { trees: 12480, planters: 356, week: 42, countries: 18 },
  latest: galleryFixture.items.slice(0, 6),
  planters: planterNames.map((name, index) => ({ id: id(100 + index), name, avatar: null, trees: 40 - index * 4 })),
  partners: partnersFixture,
};
