// Le montant d'un don, sans bibliothèque de validation : le formulaire en a besoin dès l'affichage,
// alors que les schémas (`lib/validations/donation`) ne se chargent qu'au moment de vérifier.
import { donationLimits } from "@/constants/limits";

import { currencyOfMethod, type PaymentMethodKey } from "./money";

/** Bornes d'un moyen de paiement, en unités entières de sa devise. */
export function amountBounds(method: PaymentMethodKey): { currency: string; min: number; max: number } {
  const currency = currencyOfMethod[method];
  const { min, max } = donationLimits.currencies[currency];
  return { currency, min, max };
}

export function isAllowedAmount(method: PaymentMethodKey, amount: number): boolean {
  const { min, max } = amountBounds(method);
  return Number.isInteger(amount) && amount >= min && amount <= max;
}

/** Le montant choisi à l'écran : celui saisi, sinon le bouton. `null` s'il est illisible. */
export function chosenAmount({ method, preset, custom }: { method: PaymentMethodKey; preset: number | null; custom: string }) {
  const typed = custom.replace(/\s/g, "");
  if (typed !== "") return /^\d{1,9}$/.test(typed) ? Number(typed) : null;
  const { presets } = donationLimits.currencies[currencyOfMethod[method]];
  return preset === null ? null : (presets[preset] ?? null);
}
