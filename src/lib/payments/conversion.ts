// SasPay laisse la personne changer de moyen sur sa page : la carte se paie en dollars, le Mobile
// Money en francs. Le montant est alors converti par SasPay, et son API ne permet pas de l'interdire.

import { donationLimits } from "@/constants/limits";

export type Money = { amountMinor: number; currency: string };

/**
 * Vrai si `paid` peut être la conversion de `chosen` entre francs CFA et dollars. SasPay ne publie
 * pas son taux : la fourchette, large, n'arrête que l'aberrant.
 */
export function isPlausibleConversion(chosen: Money, paid: Money): boolean {
  const amounts = new Map([chosen, paid].map((money) => [money.currency, money.amountMinor]));
  const francs = amounts.get("XOF");
  const dollars = amounts.get("USD");
  if (!francs || !dollars) return false;
  const rate = francs / dollars;
  return rate >= donationLimits.xofPerUsd.min && rate <= donationLimits.xofPerUsd.max;
}
