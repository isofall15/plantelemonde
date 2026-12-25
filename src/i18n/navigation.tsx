import { createElement, type ComponentProps } from "react";

import { navigation } from "./pathname";

const IntlLink = navigation.Link;

// À utiliser à la place de next/link et de next/navigation : la langue et les URL
// localisées sont ajoutées automatiquement.
export const { redirect, permanentRedirect, usePathname, useRouter, getPathname } = navigation;

/**
 * Sans préchargement des pages liées, sauf demande expresse : Next.js les chargerait toutes dès
 * qu'un lien s'affiche, soit une quinzaine de requêtes que personne n'a demandées (voir
 * docs/PERFORMANCE.md).
 */
export const Link = ((props: ComponentProps<typeof IntlLink>) =>
  createElement(IntlLink, { ...props, prefetch: props.prefetch ?? false })) as typeof IntlLink;
