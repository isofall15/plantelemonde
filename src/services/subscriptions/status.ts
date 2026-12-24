import "server-only";

// Où en est un paiement d'abonnement, pour l'écran de retour. S'il est encore « en attente », le
// serveur interroge lui-même SasPay : le webhook peut tarder ou se perdre.

import { AppError } from "@/lib/security/errors";
import { logger } from "@/lib/security/logger";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import { recheckSubscription } from "@/services/payments/settle";
import { fromDatabase } from "@/services/plantations/errors";

import type { SubscriptionStatus } from "@/services/shops/read";

/** `review` : de l'argent est arrivé, mais il ne correspond pas. L'équipe est prévenue. */
export type PaymentState = { status: SubscriptionStatus | "review"; expiresAt: string | null };

async function readOwn(userId: string, shopId: string, txRef: string) {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("shop_subscriptions")
    .select("id, status, expires_at, shops!inner(owner_id)")
    .eq("shop_id", shopId)
    .eq("tx_ref", txRef)
    // La RLS montre tous les abonnements aux administrateurs : « le mien » le dit.
    .eq("shops.owner_id", userId)
    .maybeSingle();
  if (error) throw fromDatabase(error);
  return data;
}

/** Les transactions ne se lisent que côté serveur : la propriété vient d'être vérifiée. */
async function isUnderReview(txRef: string): Promise<boolean> {
  const { data, error } = await createAdminSupabase()
    .from("payment_transactions")
    .select("status")
    .eq("tx_ref", txRef)
    .maybeSingle();
  if (error) throw fromDatabase(error);
  return data?.status === "anomaly";
}

export async function subscriptionPaymentState(
  userId: string,
  shopId: string,
  txRef: string,
  headers: Headers,
): Promise<PaymentState> {
  let row = await readOwn(userId, shopId, txRef);
  if (!row) throw new AppError("NOT_FOUND");

  if (row.status === "pending") {
    try {
      await recheckSubscription(row.id, txRef, headers);
      row = (await readOwn(userId, shopId, txRef)) ?? row;
    } catch (error) {
      // SasPay injoignable : l'écran dit « en attente », le webhook ou un prochain essai tranchera.
      logger.warn("subscription.recheck_failed", { error });
    }
  }
  if (row.status === "cancelled" && (await isUnderReview(txRef))) return { status: "review", expiresAt: null };
  return { status: row.status, expiresAt: row.expires_at };
}
