import "server-only";

// Dons, abonnements, paiements, anomalies et remboursements : réservés aux administrateurs. Lus
// avec leur session, la base vérifiant le rôle une seconde fois. Aucun argent n'est déplacé ici.

import { adminLimits } from "@/constants/limits";
import type { CurrentUser } from "@/lib/auth/current-user";
import { formatReceiptNumber, parseDecimalToMinor } from "@/lib/payments/money";
import { recordAudit } from "@/lib/security/audit";
import { AppError } from "@/lib/security/errors";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import type { FinanceView, RefundInput } from "@/lib/validations/admin-tools";
import { afterCursor } from "@/services/plantations/cursor";
import { fromDatabase } from "@/services/plantations/errors";

import { assertAdmin } from "./access";
import { pageOf, readCursor, type Page } from "./list";

export type FinanceRow = {
  id: string;
  createdAt: string;
  amountMinor: number;
  currency: string;
  status: string;
  /** Donateur, boutique ou référence de paiement. */
  label: string;
  details: string[];
  /** Paiement dont un remboursement peut être noté. */
  refundable: boolean;
};

const size = adminLimits.pageSize;

async function donations(cursor: string | undefined): Promise<Page<FinanceRow>> {
  const supabase = await createServerSupabase();
  let query = supabase
    .from("donations")
    .select("id, donor_name, donor_email, amount_minor, currency, status, tx_ref, created_at, receipts(number, issued_at)");
  const after = readCursor(cursor);
  if (after) query = query.or(afterCursor("created_at", after, false));
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(size + 1);
  if (error) throw fromDatabase(error);
  return pageOf(data, size, (row) => [row.created_at, row.id], (row) => {
    const receipt = Array.isArray(row.receipts) ? row.receipts[0] : row.receipts;
    return {
      id: row.id,
      createdAt: row.created_at,
      amountMinor: row.amount_minor,
      currency: row.currency,
      status: row.status,
      label: row.donor_name,
      details: [
        row.donor_email,
        row.tx_ref,
        ...(receipt ? [formatReceiptNumber(receipt.number, receipt.issued_at)] : []),
      ],
      refundable: false,
    };
  });
}

async function subscriptions(cursor: string | undefined): Promise<Page<FinanceRow>> {
  const supabase = await createServerSupabase();
  let query = supabase
    .from("shop_subscriptions")
    .select("id, amount_minor, currency, status, tx_ref, expires_at, created_at, shops(name)");
  const after = readCursor(cursor);
  if (after) query = query.or(afterCursor("created_at", after, false));
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(size + 1);
  if (error) throw fromDatabase(error);
  return pageOf(data, size, (row) => [row.created_at, row.id], (row) => ({
    id: row.id,
    createdAt: row.created_at,
    amountMinor: row.amount_minor,
    currency: row.currency,
    status: row.status,
    label: row.shops?.name ?? "",
    details: [row.tx_ref, ...(row.expires_at ? [row.expires_at.slice(0, 10)] : [])],
    refundable: false,
  }));
}

async function payments(cursor: string | undefined, anomaliesOnly: boolean): Promise<Page<FinanceRow>> {
  const supabase = await createServerSupabase();
  let query = supabase
    .from("payment_transactions")
    .select(
      "id, kind, tx_ref, provider_transaction_id, method, expected_amount_minor, confirmed_amount_minor, currency, status, created_at, donations(currency)",
    );
  if (anomaliesOnly) query = query.eq("status", "anomaly");
  const after = readCursor(cursor);
  if (after) query = query.or(afterCursor("created_at", after, false));
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(size + 1);
  if (error) throw fromDatabase(error);
  return pageOf(data, size, (row) => [row.created_at, row.id], (row) => ({
    id: row.id,
    createdAt: row.created_at,
    amountMinor: row.confirmed_amount_minor ?? row.expected_amount_minor,
    // Un don converti par le prestataire porte la devise réellement reçue (D-114).
    currency: (row.status === "succeeded" && row.donations?.currency) || row.currency,
    status: row.status,
    label: row.tx_ref,
    details: [row.kind, row.method, row.provider_transaction_id].filter((value): value is string => Boolean(value)),
    refundable: (row.status === "succeeded" || row.status === "anomaly") && row.confirmed_amount_minor !== null,
  }));
}

async function refunds(cursor: string | undefined): Promise<Page<FinanceRow>> {
  const supabase = await createServerSupabase();
  let query = supabase
    .from("refunds")
    .select("id, amount_minor, currency, provider_reference, reason, created_at, payment_transactions(tx_ref, kind)");
  const after = readCursor(cursor);
  if (after) query = query.or(afterCursor("created_at", after, false));
  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(size + 1);
  if (error) throw fromDatabase(error);
  return pageOf(data, size, (row) => [row.created_at, row.id], (row) => ({
    id: row.id,
    createdAt: row.created_at,
    amountMinor: row.amount_minor,
    currency: row.currency,
    status: "refunded",
    label: row.payment_transactions?.tx_ref ?? "",
    details: [row.provider_reference, row.reason],
    refundable: false,
  }));
}

export async function listFinances(
  viewer: CurrentUser,
  search: { vue: FinanceView; suite?: string | undefined },
): Promise<Page<FinanceRow>> {
  assertAdmin(viewer);
  switch (search.vue) {
    case "sponsoring":
      return donations(search.suite);
    case "abonnements":
      return subscriptions(search.suite);
    case "paiements":
      return payments(search.suite, false);
    case "anomalies":
      return payments(search.suite, true);
    case "remboursements":
      return refunds(search.suite);
  }
}

/** Note un remboursement déjà fait chez le prestataire. La base borne le montant (record_refund). */
export async function recordRefund(actor: CurrentUser, input: RefundInput, headers: Headers): Promise<void> {
  assertAdmin(actor);
  const amountMinor = parseDecimalToMinor(input.amount.replace(/\s/g, "").replace(",", "."));
  if (amountMinor === null || amountMinor <= 0) {
    throw new AppError("VALIDATION_FAILED", { fields: ["amount"] });
  }
  const { data, error } = await createAdminSupabase().rpc("record_refund", {
    p_actor_id: actor.id,
    p_transaction_id: input.transactionId,
    p_amount_minor: amountMinor,
    p_currency: input.currency,
    p_reference: input.reference,
    p_reason: input.reason,
  });
  // Trop grand ou mauvaise devise : la contrainte de la base, rendue en saisie invalide.
  if (error) throw fromDatabase(error);
  await recordAudit({
    action: "refund.record",
    entity: "payment_transaction",
    entityId: input.transactionId,
    actorId: actor.id,
    headers,
    metadata: { refundId: data, amountMinor, currency: input.currency, reason: input.reason },
  });
}
