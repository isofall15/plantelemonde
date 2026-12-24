// Le prix tel qu'une personne l'écrit, et tel qu'il s'affiche. Sans Zod ni secret : le navigateur
// s'en sert aussi.

import { productCurrencies, productLimits, type ProductCurrency } from "@/constants/products";
import { formatNumber } from "@/lib/utils/format";

/**
 * « 2 500 », « 12,50 » ou « 12.5 » en nombre. `null` si ce n'est pas un montant strictement positif,
 * à deux décimales au plus.
 */
export function parsePrice(value: string): number | null {
  // Les personnes groupent les milliers par des espaces, parfois insécables.
  const text = value.replace(/\s/gu, "").replace(",", ".");
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(text)) return null;
  const amount = Number(text);
  return amount > 0 && amount <= productLimits.priceMax ? amount : null;
}

/** Une monnaie sans centimes (franc CFA) n'admet que des montants entiers. */
export function fitsCurrency(amount: number, currency: ProductCurrency): boolean {
  return productCurrencies[currency] > 0 || Number.isInteger(amount);
}

/** « 2 500 F CFA », « 12,50 € » : sans centimes quand le montant est rond. */
export function formatPrice(amount: number, currency: string, locale: string): string {
  const digits = Number.isInteger(amount) ? 0 : 2;
  return formatNumber(amount, locale, {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}
