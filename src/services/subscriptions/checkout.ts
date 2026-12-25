import "server-only";

// Ouvrir le paiement d'un mois d'abonnement. Le montant et la devise sont décidés ici, jamais par
// le navigateur ; rien n'est accordé avant la vérification auprès de SasPay.

import { subscriptionPrice, subscriptionRules } from "@/constants/shops";
import { getPathname } from "@/i18n/pathname";
import type { Locale } from "@/i18n/locales";
import type { CurrentUser } from "@/lib/auth/current-user";
import { getPublicEnv } from "@/lib/env";
import { getSaspayConfig, type SaspayConfig } from "@/lib/payments/config";
import { randomReference } from "@/lib/payments/reference";
import { createCheckoutSession } from "@/lib/payments/saspay";
import { recordAudit } from "@/lib/security/audit";
import { AppError } from "@/lib/security/errors";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import { fromDatabase } from "@/services/plantations/errors";
import { assertOpen } from "@/services/settings/read";

/** Les abonnements n'ouvrent que si SasPay est correctement configuré. */
export const subscriptionsOpen = (): boolean => getSaspayConfig() !== null;

/** La boutique de cette personne, si elle peut payer un mois pour elle. */
async function payableShop(user: CurrentUser, shopId: string) {
  const supabase = await createServerSupabase();
  const shop = await supabase
    .from("shops")
    .select("country_code, status, suspension_reason")
    .eq("id", shopId)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (shop.error) throw fromDatabase(shop.error);
  if (!shop.data) throw new AppError("NOT_FOUND");
  if (shop.data.status === "closed" || shop.data.suspension_reason === "moderation") {
    throw new AppError("FORBIDDEN", { message: "boutique fermée ou suspendue par la modération" });
  }

  const [allowed, profile] = await Promise.all([
    supabase.rpc("can_open_shop", { p_user_id: user.id }),
    supabase.from("profiles").select("first_name, last_name").eq("id", user.id).maybeSingle(),
  ]);
  if (allowed.error) throw fromDatabase(allowed.error);
  if (!allowed.data) throw new AppError("TREE_REQUIRED");
  if (profile.error) throw fromDatabase(profile.error);

  const name = [profile.data?.first_name, profile.data?.last_name].filter(Boolean).join(" ");
  return { country: shop.data.country_code, customerName: name || "PlanteleMonde" };
}

export async function startSubscription(
  user: CurrentUser,
  shopId: string,
  locale: Locale,
  headers: Headers,
  config: SaspayConfig | null = getSaspayConfig(),
): Promise<{ checkoutUrl: string }> {
  if (!config) throw new AppError("SERVICE_UNAVAILABLE", { message: "abonnements fermés : SasPay n'est pas configuré" });
  if (!user.email) throw new AppError("FORBIDDEN", { message: "compte sans adresse e-mail" });
  await assertOpen("shops.open");
  const shop = await payableShop(user, shopId);

  const admin = createAdminSupabase();
  const txRef = randomReference("SUB");
  const { amountMinor, currency } = subscriptionPrice;
  const subscription = await admin
    .from("shop_subscriptions")
    .insert({ shop_id: shopId, tx_ref: txRef, amount_minor: amountMinor, currency })
    .select("id")
    .single();
  if (subscription.error) throw fromDatabase(subscription.error);
  const { id } = subscription.data;

  const back = new URL(
    getPathname({ href: { pathname: "/dashboard/boutiques/[id]", params: { id: shopId } }, locale }),
    getPublicEnv().NEXT_PUBLIC_SITE_URL,
  );
  back.searchParams.set("paiement", txRef);

  let session: { sessionId: string; checkoutUrl: string };
  try {
    session = await createCheckoutSession(config, {
      amountMinor,
      currency,
      customerName: shop.customerName,
      customerEmail: user.email,
      // La référence dans le libellé aide à retrouver l'abonnement quand SasPay annonce le paiement.
      description: `Abonnement boutique PlanteleMonde ${txRef}`,
      returnUrl: back.toString(),
      country: shop.country === "SN" ? "SN" : undefined,
      metadata: { tx_ref: txRef },
      expiresAt: new Date(Date.now() + subscriptionRules.sessionSeconds * 1000),
    });
  } catch (error) {
    await admin.from("shop_subscriptions").update({ status: "cancelled" }).eq("id", id);
    throw error;
  }

  const payment = await admin.from("payment_transactions").insert({
    kind: "subscription",
    subscription_id: id,
    tx_ref: txRef,
    provider_session_id: session.sessionId,
    expected_amount_minor: amountMinor,
    currency,
  });
  if (payment.error) throw fromDatabase(payment.error);

  await recordAudit({
    action: "subscription.created",
    entity: "subscription",
    entityId: id,
    actorId: user.id,
    headers,
    metadata: { txRef, shopId, amountMinor, currency },
  });

  return { checkoutUrl: session.checkoutUrl };
}
