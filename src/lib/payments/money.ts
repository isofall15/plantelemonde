// Montants et moyens de paiement. Sans secret : le navigateur s'en sert aussi.
//
// Partout dans l'application, un montant est un entier en centièmes de l'unité, quelle que soit la
// devise. SasPay, lui, attend et renvoie des chaînes décimales (« 5000.00 »).

import { paymentMethods } from "@/constants/features";

export type DonationCurrency = "XOF" | "USD";
export type PaymentMethodKey = "mobileMoney" | "card";

/** Chez SasPay, la carte ne se paie qu'en dollars, et le Mobile Money en monnaie locale. */
export const currencyOfMethod: Readonly<Record<PaymentMethodKey, DonationCurrency>> = {
  mobileMoney: "XOF",
  card: "USD",
};

export const offeredMethods: readonly PaymentMethodKey[] = (["card", "mobileMoney"] as const).filter(
  (method) => paymentMethods[method],
);

export const toMinor = (units: number): number => Math.round(units * 100);

export const toDecimalString = (minor: number): string =>
  `${Math.trunc(minor / 100)}.${String(Math.abs(minor % 100)).padStart(2, "0")}`;

/** Une chaîne décimale du prestataire, en centièmes. `null` si elle n'est pas exactement lisible. */
export function parseDecimalToMinor(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d{1,12}(\.\d{1,2})?$/.test(value)) return null;
  const [units = "0", cents = ""] = value.split(".");
  return Number(units) * 100 + Number(cents.padEnd(2, "0"));
}

export function formatMoney(minor: number, currency: string, locale: string): string {
  const digits = minor % 100 === 0 ? 0 : 2;
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(minor / 100);
}

/** Numéro affiché sur un reçu : l'année d'émission, puis le numéro de la suite. */
export const formatReceiptNumber = (number: number, issuedAt: string): string =>
  `PLM-${new Date(issuedAt).getUTCFullYear()}-${String(number).padStart(6, "0")}`;
