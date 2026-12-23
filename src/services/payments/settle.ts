import "server-only";

// La seule porte vers « don réussi ». Le serveur lit la transaction chez SasPay, puis la base
// compare et écrit, sous verrou. Ni le navigateur ni le contenu d'un webhook n'y suffisent.

import { donationLimits } from "@/constants/limits";
import { getSaspayConfig, type SaspayConfig } from "@/lib/payments/config";
import { formatMoney } from "@/lib/payments/money";
import { getCheckoutState, verifyTransaction, type VerifiedTransaction } from "@/lib/payments/saspay";
import { recordAudit } from "@/lib/security/audit";
import { AppError } from "@/lib/security/errors";
import { createAdminSupabase } from "@/lib/supabase/admin";
import type { WebhookEvent } from "@/lib/validations/donation";

import { alertTeam, sendReceipt } from "./emails";

export type Outcome =
  | "succeeded"
  | "failed"
  | "anomaly"
  | "duplicate_payment"
  | "pending"
  | "unchanged"
  | "unknown"
  | "ignored";

/** Dons récents interrogés chez SasPay pour rattacher un paiement annoncé. */
const MAX_CANDIDATES = 25;
const CANDIDATE_HOURS = 48;

async function settle(txRef: string, verified: VerifiedTransaction, network: string | null, headers: Headers) {
  const admin = createAdminSupabase();
  const settled = await admin.rpc("settle_donation", {
    p_tx_ref: txRef,
    p_transaction_id: verified.id,
    p_status: verified.status,
    // Un montant ou une devise illisibles ne correspondent à rien : anomalie, jamais de reçu.
    p_amount_minor: verified.amountMinor ?? 0,
    p_currency: verified.currency ?? "",
    p_method: verified.method ?? network ?? "",
    p_payload: verified.payload as Record<string, string>,
  });
  if (settled.error) throw new AppError("INTERNAL", { cause: settled.error });
  const outcome = settled.data as Outcome;

  const donation = await admin.from("donations").select("id, amount_minor, currency").eq("tx_ref", txRef).maybeSingle();
  if (donation.error) throw new AppError("INTERNAL", { cause: donation.error });
  if (!donation.data) return { outcome, receiptFailed: false };
  const { id, amount_minor: amountMinor, currency } = donation.data;

  if (outcome === "succeeded" || outcome === "failed" || outcome === "anomaly" || outcome === "duplicate_payment") {
    await recordAudit({
      action: `donation.${outcome}`,
      entity: "donation",
      entityId: id,
      actorId: null,
      headers,
      metadata: {
        txRef,
        transactionId: verified.id,
        receivedMinor: verified.amountMinor,
        receivedCurrency: verified.currency,
      },
    });
  }
  if (outcome === "anomaly" || outcome === "duplicate_payment") {
    await alertTeam({
      txRef,
      reason: outcome === "anomaly" ? "montant ou devise différents" : "second paiement pour un même don",
      expected: formatMoney(amountMinor, currency, "fr"),
      received: `${verified.payload.requested_amount ?? "?"} ${verified.currency ?? "?"}`,
    });
  }
  // « unchanged » : un rejeu du webhook réessaie un reçu qui n'avait pas pu partir.
  const receiptDue = outcome === "succeeded" || (outcome === "unchanged" && verified.status === "SUCCESS");
  return { outcome, receiptFailed: receiptDue && (await sendReceipt(id)) === false };
}

/**
 * Le don auquel appartient une transaction. SasPay n'y met ni notre référence ni la page de
 * paiement : on interroge les pages ouvertes récemment, et seule celle qui désigne cette
 * transaction fait foi.
 */
async function findDonation(config: SaspayConfig, verified: VerifiedTransaction): Promise<string | null> {
  const admin = createAdminSupabase();
  const known = await admin
    .from("payment_transactions")
    .select("tx_ref")
    .eq("provider_transaction_id", verified.id)
    .maybeSingle();
  if (known.error) throw new AppError("INTERNAL", { cause: known.error });
  if (known.data) return known.data.tx_ref;

  const recent = await admin
    .from("payment_transactions")
    .select("tx_ref, provider_session_id, expected_amount_minor, currency, status")
    .not("provider_session_id", "is", null)
    .gt("created_at", new Date(Date.now() - CANDIDATE_HOURS * 3600 * 1000).toISOString())
    .order("created_at", { ascending: false })
    .limit(200);
  if (recent.error) throw new AppError("INTERNAL", { cause: recent.error });

  const hint = /DON-[A-Z0-9]{16}/.exec(verified.description)?.[0];
  // La référence du libellé d'abord, puis le même montant, puis les dons encore ouverts.
  const rank = (row: (typeof recent.data)[number]) =>
    (row.tx_ref === hint ? 4 : 0) +
    (row.expected_amount_minor === verified.amountMinor && row.currency === verified.currency ? 2 : 0) +
    (row.status === "pending" ? 1 : 0);
  const candidates = [...recent.data].sort((a, b) => rank(b) - rank(a)).slice(0, MAX_CANDIDATES);

  for (const candidate of candidates) {
    if (!candidate.provider_session_id) continue;
    const state = await getCheckoutState(config, candidate.provider_session_id);
    if (state.transactionId === verified.id) return candidate.tx_ref;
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
  const txRef = await findDonation(config, verified);
  if (!txRef) {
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
  const { outcome, receiptFailed } = await settle(txRef, verified, event.data.network ?? null, headers);
  // Le don est confirmé, mais son reçu n'est pas parti : répondre en erreur, et SasPay représente
  // l'événement (cinq fois en deux heures).
  if (receiptFailed) throw new AppError("SERVICE_UNAVAILABLE", { message: "reçu non envoyé" });
  return outcome;
}

/**
 * Pour la page de retour, quand le webhook tarde ou s'est perdu : le serveur interroge lui-même
 * SasPay, au plus une fois toutes les quelques secondes par don.
 */
export async function recheckDonation(
  donationId: string,
  txRef: string,
  headers: Headers,
  config: SaspayConfig | null = getSaspayConfig(),
): Promise<void> {
  if (!config) return;
  const admin = createAdminSupabase();
  const before = new Date(Date.now() - donationLimits.recheckSeconds * 1000).toISOString();
  const claimed = await admin
    .from("payment_transactions")
    .update({ checked_at: new Date().toISOString() })
    .eq("donation_id", donationId)
    .not("provider_session_id", "is", null)
    .or(`checked_at.is.null,checked_at.lt.${before}`)
    .select("provider_session_id");
  if (claimed.error) throw new AppError("INTERNAL", { cause: claimed.error });
  const sessionId = claimed.data[0]?.provider_session_id;
  if (!sessionId) return;

  const state = await getCheckoutState(config, sessionId);
  if (state.transactionId) {
    await settle(txRef, await verifyTransaction(config, state.transactionId), null, headers);
  } else if (state.status === "EXPIRED" || state.status === "CANCELLED") {
    await admin.from("donations").update({ status: "failed" }).eq("id", donationId).eq("status", "pending");
  }
}
