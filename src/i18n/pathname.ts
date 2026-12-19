// La navigation de next-intl, à part de `navigation.tsx` : le plan du site et les métadonnées ont
// besoin de `getPathname` sans rien de ce qui concerne les liens affichés.

import { createNavigation } from "next-intl/navigation";

import { routing } from "./routing";

export const navigation = createNavigation(routing);
export const { getPathname } = navigation;
