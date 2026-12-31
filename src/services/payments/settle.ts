import "server-only";

// La seule porte vers « paiement réussi », pour les dons comme pour les abonnements de boutique.
// Le serveur lit la transaction chez SasPay, puis la base compare et écrit, sous verrou. Ni le
// navigateur ni le contenu d'un webhook n'y suffisent.

import { donationLimits } from "@/constants/limits";
import { subscriptionRules } from "@/constants/shops";
import { getSaspayConfig, type SaspayConfig } from "@/lib/payments/config";
import { isPlausibleConversion, type Money } from "@/lib/payments/conversion";
import { formatMoney } from "@/lib/payments/money";
import { getCheckoutSession, getCheckoutState, verifyTransaction, type VerifiedTransaction } from "@/lib/payments/saspay";
import { recordAudit } from "@/lib/security/audit";
import { AppError } from "@/lib/security/errors";
import { createAdminSupabase } from "@/lib/supabase/admin";
import type { WebhookEvent } from "@/lib/validations/donation";
import { subscriptionTarget } from "@/services/subscriptions/target";

import { alertTeam, sendReceipt } from "./emails";
import type { Outcome, PaymentKind, PaymentTarget } from "./target";

export type { Outcome } from "./target";

/** Paiements récents interrogés chez SasPay pour rattacher une transaction annoncée. */
const MAX_CANDIDATES = 25;
const CANDIDATE_HOURS = 48;

const donationTarget: PaymentTarget = {
  entity: "donation",
  rpc: "settle_donation",
  label: "sponsoring",

  async load(txRef) {
    const { data, error } = await createAdminSupabase()
      .from("donations")
      .select("id, amount_minor, currency")
      .eq("tx_ref", txRef)
      .maybeSingle();
    if (error) throw new AppError("INTERNAL", { cause: error });
    return data && { id: data.id, amountMinor: data.amount_minor, currency: data.currency };
  },

  // « unchanged » sur un paiement réussi : un rejeu du webhook réessaie un reçu qui n'avait pas pu
  // partir.
  async followUp(id, outcome, paid) {
    const due = outcome === "succeeded" || (outcome === "unchanged" && paid);
    return !due || (await sendReceipt(id)) !== false;
  },

  async abandon(id) {
    await createAdminSupabase().from("donations").update({ status: "failed" }).eq("id", id).eq("status", "pending");
  },
};

const targets: Readonly<Record<PaymentKind, PaymentTarget>> = {
  donation: donationTarget,
  subscription: subscriptionTarget,
};

/** Ce qui part à l'équipe quand l'argent reçu ne correspond pas à ce qui était attendu. */
function alertReason(outcome: Outcome, label: string): string | null {
  if (outcome === "anomaly") return "montant ou devise différents";
  if (outcome === "duplicate_payment") return `second paiement pour un même ${label}`;
  return outcome === "closed_shop" ? "paiement pour une boutique fermée" : null;
}

/**
 * La devise payée n'est pas celle choisie sur le site : la personne a changé de moyen chez SasPay.
 * La conversion n'est admise que si la page ouverte pour ce paiement désigne bien cette
 * transaction, porte toujours le montant demandé, et que le taux est plausible.
 */
async function isSessionConversion(
  config: SaspayConfig,
  txRef: string,
  chosen: Money,
  verified: VerifiedTransaction,
): Promise<boolean> {
  const { amountMinor, currency } = verified;
  if (verified.status !== "SUCCESS" || amountMinor === null || currency === null) return false;
  if (!isPlausibleConversion(chosen, { amountMinor, currency })) return false;

  const opened = await createAdminSupabase()
    .from("payment_transactions")
    .select("provider_session_id")
    .eq("tx_ref", txRef)
    .not("provider_session_id", "is", null)
    .limit(1)
    .maybeSingle();
  if (opened.error) throw new AppError("INTERNAL", { cause: opened.error });
  const sessionId = opened.data?.provider_session_id;
  if (!sessionId) return false;

  const [page, state] = await Promise.all([getCheckoutSession(config, sessionId), getCheckoutState(config, sessionId)]);
  return state.transactionId === verified.id && page.currency === chosen.currency && page.amountMinor === chosen.amountMinor;
}

async function settle(
  config: SaspayConfig,
  target: PaymentTarget,
  txRef: string,
  verified: VerifiedTransaction,
  network: string | null,
  headers: Headers,
) {
  // Lu avant l'écriture : c'est le montant demandé, qu'une conversion va remplacer.
  const chosen = await target.load(txRef);
  const converted = chosen !== null && (await isSessionConversion(config, txRef, chosen, verified));

  const settled = await createAdminSupabase().rpc(target.rpc, {
    p_tx_ref: txRef,
    p_transaction_id: verified.id,
    p_status: verified.status,
    // Un montant ou une devise illisibles ne correspondent à rien : anomalie, rien n'est accordé.
    p_amount_minor: verified.amountMinor ?? 0,
    p_currency: verified.currency ?? "",
    p_method: verified.method ?? network ?? "",
    p_payload: verified.payload as Record<string, string>,
    p_converted: converted,
  });
  if (settled.error) throw new AppError("INTERNAL", { cause: settled.error });
  const outcome = settled.data as Outcome;

  if (!chosen) return { outcome, followedUp: true };

  if (outcome !== "pending" && outcome !== "unchanged" && outcome !== "unknown") {
    await recordAudit({
      action: `${target.entity}.${outcome}`,
      entity: target.entity,
      entityId: chosen.id,
      actorId: null,
      headers,
      metadata: {
        txRef,
        transactionId: verified.id,
        receivedMinor: verified.amountMinor,
        receivedCurrency: verified.currency,
        ...(converted ? { chosenMinor: chosen.amountMinor, chosenCurrency: chosen.currency } : {}),
      },
    });
  }
  const reason = alertReason(outcome, target.label);
  if (reason) {
    await alertTeam({
      kind: target.entity,
      txRef,
      reason,
      expected: formatMoney(chosen.amountMinor, chosen.currency, "fr"),
      received: `${verified.payload.requested_amount ?? "?"} ${verified.currency ?? "?"}`,
    });
  }
  return { outcome, followedUp: await target.followUp(chosen.id, outcome, verified.status === "SUCCESS") };
}

/**
 * Le paiement auquel appartient une transaction. La documentation de SasPay n'y annonce ni notre
 * référence ni la page de paiement : on interroge les pages ouvertes récemment, et seule celle qui
 * désigne cette transaction fait foi.
 */
async function findPayment(
  config: SaspayConfig,
  verified: VerifiedTransaction,
): Promise<{ txRef: string; kind: PaymentKind } | null> {
  const admin = createAdminSupabase();
  const known = await admin
    .from("payment_transactions")
    .select("tx_ref, kind")
    .eq("provider_transaction_id", verified.id)
    .maybeSingle();
  if (known.error) throw new AppError("INTERNAL", { cause: known.error });
  if (known.data) return { txRef: known.data.tx_ref, kind: known.data.kind };

  const recent = await admin
    .from("payment_transactions")
    .select("tx_ref, kind, provider_session_id, expected_amount_minor, currency, status")
    .not("provider_session_id", "is", null)
    .gt("created_at", new Date(Date.now() - CANDIDATE_HOURS * 3600 * 1000).toISOString())
    .order("created_at", { ascending: false })
    .limit(200);
  if (recent.error) throw new AppError("INTERNAL", { cause: recent.error });

  const hint = /(?:DON|SUB)-[A-Z0-9]{16}/.exec(verified.description)?.[0];
  // La référence du libellé d'abord, puis le même montant, puis les paiements encore ouverts.
  const rank = (row: (typeof recent.data)[number]) =>
    (row.tx_ref === hint ? 4 : 0) +
    (row.expected_amount_minor === verified.amountMinor && row.currency === verified.currency ? 2 : 0) +
    (row.status === "pending" ? 1 : 0);
  const candidates = [...recent.data].sort((a, b) => rank(b) - rank(a)).slice(0, MAX_CANDIDATES);

  for (const candidate of candidates) {
    if (!candidate.provider_session_id) continue;
    const state = await getCheckoutState(config, candidate.provider_session_id);
    if (state.transactionId === verified.id) return { txRef: candidate.tx_ref, kind: candidate.kind };
  }
  return null;
}

/** Traite un webhook déjà authentifié. Son contenu ne sert qu'à savoir quoi aller vérifier. */
export async function handleWebhook(
  event: WebhookEvent,
  headers: Headers,
  config: SaspayConfig | null = getSaspayConfig(),
): Promise<Outcome> {
  const transactionId = event.data.id;
  if (!event.event.startsWith("transaction.") || !transactionId) return "ignored";
  if (!/^[0-9a-f-]{36}$/i.test(transactionId)) return "ignored";
  // Sans configuration, répondre en erreur : SasPay représentera l'événement.
  if (!config) throw new AppError("SERVICE_UNAVAILABLE", { message: "SasPay n'est pas configuré" });

  const verified = await verifyTransaction(config, transactionId);
  const payment = await findPayment(config, verified);
  if (!payment) {
    await recordAudit({
      action: "payment.unknown_transaction",
      entity: "payment",
      entityId: transactionId,
      actorId: null,
      headers,
      metadata: { event: event.event, status: verified.status },
    });
    return "unknown";
  }
  const { outcome, followedUp } = await settle(
    config,
    targets[payment.kind],
    payment.txRef,
    verified,
    event.data.network ?? null,
    headers,
  );
  // Le don est confirmé, mais son reçu n'est pas parti : répondre en erreur, et SasPay représente
  // l'événement (cinq fois en deux heures).
  if (!followedUp) throw new AppError("SERVICE_UNAVAILABLE", { message: "reçu non envoyé" });
  return outcome;
}

/**
 * Pour la page de retour, quand le webhook tarde ou s'est perdu : le serveur interroge lui-même
 * SasPay, au plus une fois toutes les quelques secondes par paiement.
 */
async function recheck(
  kind: PaymentKind,
  id: string,
  txRef: string,
  headers: Headers,
  config: SaspayConfig | null,
): Promise<void> {
  if (!config) return;
  const seconds = kind === "donation" ? donationLimits.recheckSeconds : subscriptionRules.recheckSeconds;
  const before = new Date(Date.now() - seconds * 1000).toISOString();
  const claimed = await createAdminSupabase()
    .from("payment_transactions")
    .update({ checked_at: new Date().toISOString() })
    .eq(kind === "donation" ? "donation_id" : "subscription_id", id)
    .not("provider_session_id", "is", null)
    .or(`checked_at.is.null,checked_at.lt.${before}`)
    .select("provider_session_id");
  if (claimed.error) throw new AppError("INTERNAL", { cause: claimed.error });
  const sessionId = claimed.data[0]?.provider_session_id;
  if (!sessionId) return;

  const target = targets[kind];
  const state = await getCheckoutState(config, sessionId);
  if (state.transactionId) {
    await settle(config, target, txRef, await verifyTransaction(config, state.transactionId), null, headers);
  } else if (state.status === "EXPIRED" || state.status === "CANCELLED") {
    await target.abandon(id);
  }
}

export function recheckDonation(
  donationId: string,
  txRef: string,
  headers: Headers,
  config: SaspayConfig | null = getSaspayConfig(),
): Promise<void> {
  return recheck("donation", donationId, txRef, headers, config);
}

export function recheckSubscription(
  subscriptionId: string,
  txRef: string,
  headers: Headers,
  config: SaspayConfig | null = getSaspayConfig(),
): Promise<void> {
  return recheck("subscription", subscriptionId, txRef, headers, config);
}
