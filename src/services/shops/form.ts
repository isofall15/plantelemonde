import "server-only";

// Ce que le formulaire d'une boutique propose : les pays avec leur indicatif, et ses valeurs de
// départ. Les indicatifs viennent de la bibliothèque qui valide les numéros, sur le serveur seul.

import type { Locale } from "@/i18n/locales";
import { dialCodeOf, splitPhone } from "@/lib/shops/phone";
import { createServerSupabase } from "@/lib/supabase/server";
import type { ShopFormValues } from "@/lib/validations/shop";
import { fromDatabase } from "@/services/plantations/errors";
import { listCountryOptions } from "@/services/plantations/reference-lists";

import type { MyShop } from "./read";

export type ShopCountry = { code: string; name: string; dialCode: string | null };

/** La plateforme est née au Sénégal : c'est l'indicatif proposé à qui n'a pas dit son pays. */
export const DEFAULT_DIAL_CODE = "+221";

export async function shopCountries(locale: Locale): Promise<ShopCountry[]> {
  const { countries } = await listCountryOptions(locale);
  return countries.map(({ code, name }) => ({ code, name, dialCode: dialCodeOf(code) }));
}

/** Le formulaire vide, déjà placé dans le pays du profil. */
export async function newShopValues(userId: string): Promise<ShopFormValues> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase.from("profiles").select("country_code, city").eq("id", userId).maybeSingle();
  if (error) throw fromDatabase(error);
  const countryCode = data?.country_code ?? "";
  return {
    name: "",
    description: "",
    address: "",
    countryCode,
    city: data?.city ?? "",
    dialCode: dialCodeOf(countryCode) ?? DEFAULT_DIAL_CODE,
    phone: "",
  };
}

export function editShopValues(shop: MyShop): ShopFormValues {
  const phone = shop.phone ? splitPhone(shop.phone) : null;
  return {
    name: shop.name,
    description: shop.description,
    address: shop.address,
    countryCode: shop.countryCode,
    city: shop.city,
    dialCode: phone?.dialCode ?? dialCodeOf(shop.countryCode) ?? DEFAULT_DIAL_CODE,
    phone: phone?.local ?? "",
  };
}
