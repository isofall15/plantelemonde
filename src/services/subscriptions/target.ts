import "server-only";

// Ce qu'un abonnement de boutique a de propre quand un paiement est confirmé ou abandonné. La
// vérification auprès de SasPay est celle des dons (services/payments/settle.ts).

import { AppError } from "@/lib/security/errors";
import { createAdminSupabase } from "@/lib/supabase/admin";
import type { PaymentTarget } from "@/services/payments/target";
import { refreshPublicShops } from "@/services/shops/refresh";

export const subscriptionTarget: PaymentTarget = {
  entity: "subscription",
  rpc: "settle_subscription",
  label: "abonnement",

  async load(txRef) {
    const { data, error } = await createAdminSupabase()
      .from("shop_subscriptions")
      .select("id, amount_minor, currency")
      .eq("tx_ref", txRef)
      .maybeSingle();
    if (error) throw new AppError("INTERNAL", { cause: error });
    return data && { id: data.id, amountMinor: data.amount_minor, currency: data.currency };
  },

  async followUp(_id, outcome) {
    if (outcome === "succeeded") refreshPublicShops();
    return true;
  },

  async abandon(id) {
    const { error } = await createAdminSupabase()
      .from("shop_subscriptions")
      .update({ status: "cancelled" })
      .eq("id", id)
      .eq("status", "pending");
    if (error) throw new AppError("INTERNAL", { cause: error });
  },
};
