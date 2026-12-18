/** Les trois catégories de la page Partenaires, dans leur ordre d'affichage. */
export const partnerCategories = ["ngo", "organisation", "school"] as const;

export type PartnerCategory = (typeof partnerCategories)[number];

/** Un partenaire, dans la langue de la page. */
export type Partner = {
  id: string;
  name: string;
  description: string;
  category: PartnerCategory;
  logo: string | null;
  website: string | null;
};
