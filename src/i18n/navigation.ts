import { createNavigation } from "next-intl/navigation";

import { routing } from "./routing";

// À utiliser à la place de next/link et de next/navigation : la langue et les URL
// localisées sont ajoutées automatiquement.
export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing);
