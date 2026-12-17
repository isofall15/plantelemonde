/** Pays affichés par page du classement. */
export const RANKING_PAGE_SIZE = 20;

/** De quoi ranger tous les pays du monde : la norme ISO 3166 en compte 249. */
export const RANKING_PAGES = Math.ceil(250 / RANKING_PAGE_SIZE);
