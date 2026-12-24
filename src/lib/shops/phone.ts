import "server-only";

// Numéro de téléphone d'une boutique. La bibliothèque connaît les longueurs et les préfixes de
// chaque pays ; elle reste sur le serveur, le navigateur n'en reçoit rien.

import { getCountryCallingCode, isSupportedCountry, parsePhoneNumberFromString } from "libphonenumber-js/min";

/** Le numéro au format E.164 (« +221771234567 »), ou `null` s'il n'existe pas. */
export function toE164(dialCode: string, local: string): string | null {
  // Les personnes écrivent des espaces, des points, des tirets ou des parenthèses.
  const digits = local.replace(/[\s.\-()]/g, "");
  if (!/^\d{4,14}$/.test(digits) || !/^\+\d{1,3}$/.test(dialCode)) return null;
  const parsed = parsePhoneNumberFromString(`${dialCode}${digits}`);
  return parsed?.isValid() ? parsed.number : null;
}

/** L'indicatif d'un pays (« +221 » pour « SN »), ou `null` s'il n'en a pas. */
export function dialCodeOf(country: string): string | null {
  return isSupportedCountry(country) ? `+${getCountryCallingCode(country)}` : null;
}

/** Un numéro enregistré, séparé en indicatif et numéro, pour le formulaire de correction. */
export function splitPhone(e164: string): { dialCode: string; local: string } | null {
  const parsed = parsePhoneNumberFromString(e164);
  return parsed ? { dialCode: `+${parsed.countryCallingCode}`, local: parsed.nationalNumber } : null;
}
