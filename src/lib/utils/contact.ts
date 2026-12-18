import { CONTACT } from "@/constants/site";

/** Le lien d'appel : le numéro affiché, sans ses espaces. */
export const phoneHref = `tel:${CONTACT.phone.replaceAll(" ", "")}`;

export const emailHref = `mailto:${CONTACT.email}`;

/** L'adresse postale, avec le nom du pays dans la langue demandée. */
export function contactAddress(locale: string): string {
  const country = new Intl.DisplayNames([locale], { type: "region" }).of(CONTACT.countryCode);
  return [...CONTACT.places, country].join(", ");
}
