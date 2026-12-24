// Les périodes d'abonnement, et ce que l'écran dit d'une boutique. La base fait foi
// (settle_subscription) : ces fonctions servent à annoncer la date à l'avance et à l'afficher.

import { subscriptionRules } from "@/constants/shops";

/** Un mois après, en temps universel, comme la base (private.add_month). */
export function addMonth(from: Date): Date {
  const year = from.getUTCFullYear();
  const next = from.getUTCMonth() + 1;
  // Le 31 janvier donne le dernier jour de février.
  const lastDay = new Date(Date.UTC(year, next + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(
      year,
      next,
      Math.min(from.getUTCDate(), lastDay),
      from.getUTCHours(),
      from.getUTCMinutes(),
      from.getUTCSeconds(),
      from.getUTCMilliseconds(),
    ),
  );
}

/** La période qu'ouvrirait un paiement confirmé maintenant : à la suite de celle en cours. */
export function nextPeriod(now: Date, paidUntil: Date | null): { start: Date; end: Date } {
  const start = paidUntil && paidUntil > now ? paidUntil : now;
  return { start, end: addMonth(start) };
}

export type ShopStatus = "draft" | "active" | "suspended" | "closed";
export type SuspensionReason = "expired" | "moderation";

/** Ce que l'écran montre : la date d'échéance passe avant le statut enregistré. */
export type ShopState = "draft" | "active" | "expiring" | "expired" | "moderated" | "closed";

export function shopState(
  shop: { status: ShopStatus; suspensionReason: SuspensionReason | null; paidUntil: Date | null },
  now: Date,
): ShopState {
  if (shop.status === "closed") return "closed";
  if (shop.suspensionReason === "moderation") return "moderated";
  if (!shop.paidUntil) return "draft";
  if (shop.paidUntil <= now) return "expired";
  const soon = subscriptionRules.expiringSoonDays * 24 * 3600 * 1000;
  return shop.paidUntil.getTime() - now.getTime() <= soon ? "expiring" : "active";
}
