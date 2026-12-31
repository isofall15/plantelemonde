import "server-only";

// Ouverture d'un don : contrôles contre le spam, enregistrement « en attente », puis page de
// paiement demandée à SasPay avec un montant calculé ici. Rien n'est confirmé à ce stade.

import { donationLimits } from "@/constants/limits";
import { getPathname } from "@/i18n/pathname";
import type { Locale } from "@/i18n/locales";
import { getPublicEnv } from "@/lib/env";
import { getSaspayConfig, type SaspayConfig } from "@/lib/payments/config";
import { currencyOfMethod, toMinor } from "@/lib/payments/money";
import { createReceiptToken } from "@/lib/payments/receipt-link";
import { randomReference } from "@/lib/payments/reference";
import { createCheckoutSession } from "@/lib/payments/saspay";
import { recordAudit } from "@/lib/security/audit";
import { AppError } from "@/lib/security/errors";
import { hashIdentifier } from "@/lib/security/ip";
import { createAdminSupabase } from "@/lib/supabase/admin";
import type { DonationRequest } from "@/lib/validations/donation";
import { assertHuman } from "@/services/auth/limits";
import { consumeRateLimit } from "@/services/security/rate-limit-store";
import { assertOpen } from "@/services/settings/read";

/** La page de don n'ouvre son formulaire que si SasPay est correctement configuré. */
export const donationsOpen = (): boolean => getSaspayConfig() !== null;

/** Référence d'un don. Le suivi demande en plus un lien signé. */
export const newReference = (): string => randomReference("DON");

/** Adresse d'une page de suivi d'un don, avec son lien signé. */
export function donationLink(path: "/sponsoring/retour" | "/sponsoring/recu", locale: string, txRef: string, now = Date.now()) {
  const token = createReceiptToken(txRef, Math.floor(now / 1000) + donationLimits.receiptLinkSeconds);
  const url = new URL(getPathname({ href: path, locale: locale as Locale }), getPublicEnv().NEXT_PUBLIC_SITE_URL);
  url.search = new URLSearchParams({ ref: txRef, t: token }).toString();
  return url.toString();
}

export async function createDonation(
  input: DonationRequest,
  userId: string | null,
  headers: Headers,
  config: SaspayConfig | null = getSaspayConfig(),
): Promise<{ checkoutUrl: string }> {
  if (!config) throw new AppError("SERVICE_UNAVAILABLE", { message: "dons fermés : SasPay n'est pas configuré" });

  await assertHuman(input.captchaToken, headers);

  const verdict = await consumeRateLimit(
    `donations.create|email:${hashIdentifier(`email:${input.email}`)}`,
    donationLimits.perEmail,
  );
  if (!verdict.allowed) throw new AppError("RATE_LIMITED", { retryAfterSeconds: verdict.retryAfterSeconds });
  // L'administration peut suspendre les dons sans redéploiement.
  await assertOpen("donations.open");

  const admin = createAdminSupabase();
  const txRef = newReference();
  const amountMinor = toMinor(input.amount);
  const currency = currencyOfMethod[input.method];

  const donation = await admin
    .from("donations")
    .insert({
      user_id: userId,
      donor_name: input.name,
      donor_email: input.email,
      locale: input.locale,
      amount_minor: amountMinor,
      currency,
      tx_ref: txRef,
    })
    .select("id")
    .single();
  if (donation.error) throw new AppError("INTERNAL", { cause: donation.error });

  let session: { sessionId: string; checkoutUrl: string };
  try {
    session = await createCheckoutSession(config, {
      amountMinor,
      currency,
      customerName: input.name,
      customerEmail: input.email,
      // La référence dans le libellé aide à retrouver le don quand SasPay annonce le paiement.
      description: `Sponsoring PlanteleMonde ${txRef}`,
      returnUrl: donationLink("/sponsoring/retour", input.locale, txRef),
      country: input.method === "mobileMoney" ? "SN" : undefined,
      metadata: { tx_ref: txRef },
      expiresAt: new Date(Date.now() + donationLimits.sessionSeconds * 1000),
    });
  } catch (error) {
    await admin.from("donations").update({ status: "failed" }).eq("id", donation.data.id);
    throw error;
  }

  const payment = await admin.from("payment_transactions").insert({
    donation_id: donation.data.id,
    tx_ref: txRef,
    provider_session_id: session.sessionId,
    expected_amount_minor: amountMinor,
    currency,
  });
  if (payment.error) throw new AppError("INTERNAL", { cause: payment.error });

  await recordAudit({
    action: "donation.created",
    entity: "donation",
    entityId: donation.data.id,
    actorId: userId,
    headers,
    metadata: { txRef, amountMinor, currency, method: input.method },
  });

  return { checkoutUrl: session.checkoutUrl };
}
