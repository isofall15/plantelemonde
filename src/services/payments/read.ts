import "server-only";

// Ce qu'une personne peut lire de ses dons : par son compte (la base filtre), ou, sans compte, par
// le lien signé reçu après le paiement.

import { donationLimits } from "@/constants/limits";
import { getCurrentUser } from "@/lib/auth/current-user";
import { isReceiptTokenValid } from "@/lib/payments/receipt-link";
import { AppError } from "@/lib/security/errors";
import { logger } from "@/lib/security/logger";
import { createAdminSupabase } from "@/lib/supabase/admin";
import { createServerSupabase } from "@/lib/supabase/server";
import type { Database } from "@/types/supabase";

import { recheckDonation } from "./settle";

export type DonationStatus = Database["public"]["Enums"]["donation_status"];

export type DonationView = {
  txRef: string;
  status: DonationStatus;
  amountMinor: number;
  currency: string;
  createdAt: string;
  donorName: string;
  receipt: { number: number; issuedAt: string } | null;
};

const columns =
  "id, user_id, tx_ref, status, amount_minor, currency, created_at, donor_name, receipts(number, issued_at)";

type Row = {
  id: string;
  user_id: string | null;
  tx_ref: string;
  status: DonationStatus;
  amount_minor: number;
  currency: string;
  created_at: string;
  donor_name: string;
  receipts: { number: number; issued_at: string } | { number: number; issued_at: string }[] | null;
};

function toView(row: Row): DonationView {
  const receipt = [row.receipts].flat()[0];
  return {
    txRef: row.tx_ref,
    status: row.status,
    amountMinor: row.amount_minor,
    currency: row.currency,
    createdAt: row.created_at,
    donorName: row.donor_name,
    receipt: receipt ? { number: receipt.number, issuedAt: receipt.issued_at } : null,
  };
}

async function findRow(txRef: string): Promise<Row | null> {
  const { data, error } = await createAdminSupabase().from("donations").select(columns).eq("tx_ref", txRef).maybeSingle();
  if (error) throw new AppError("SERVICE_UNAVAILABLE", { message: "Lecture du don impossible", cause: error });
  return data;
}

type Access = { txRef: string; token: string | undefined; userId: string | null };

const mayRead = (row: Row, { token, userId }: Access) =>
  isReceiptTokenValid(token, row.tx_ref) || (userId !== null && row.user_id === userId);

/** Le don, ou `null` : une référence inconnue et un accès refusé se répondent pareil. */
export async function readDonation(access: Access): Promise<DonationView | null> {
  const row = await findRow(access.txRef);
  return row && mayRead(row, access) ? toView(row) : null;
}

/**
 * L'état d'un don, pour la page de retour. Tant qu'il est en attente, le serveur peut reposer la
 * question à SasPay. Rien de ce que dit le navigateur n'entre dans la réponse.
 */
export async function followDonation(access: Access, headers: Headers): Promise<DonationView | null> {
  let row = await findRow(access.txRef);
  if (!row || !mayRead(row, access)) return null;

  if (row.status === "pending" || row.status === "failed") {
    try {
      await recheckDonation(row.id, row.tx_ref, headers);
      row = (await findRow(access.txRef)) ?? row;
    } catch (error) {
      // SasPay injoignable : l'état en base reste vrai, on le rend tel quel.
      logger.warn("donation.recheck_failed", { error });
    }
  }
  return toView(row);
}

export type DonationPage = { items: DonationView[]; hasMore: boolean };

/** Les dons de la personne connectée, les plus récents d'abord. La RLS ne rend que les siens. */
export async function listMyDonations(userId: string, page = 1): Promise<DonationPage> {
  const size = donationLimits.pageSize;
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("donations")
    .select(columns)
    // Un administrateur lit tous les dons : sa page « mes dons » ne montre que les siens.
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range((page - 1) * size, page * size);
  if (error) throw new AppError("SERVICE_UNAVAILABLE", { message: "Lecture des dons impossible", cause: error });
  return { items: data.slice(0, size).map(toView), hasMore: data.length > size };
}

/** Nom et adresse de la personne connectée, pour préremplir le formulaire. */
export async function readDonorPrefill(): Promise<{ name: string; email: string } | null> {
  const user = await getCurrentUser();
  if (!user) return null;

  const supabase = await createServerSupabase();
  const { data, error } = await supabase.from("profiles").select("first_name, last_name").eq("id", user.id).maybeSingle();
  if (error) throw new AppError("SERVICE_UNAVAILABLE", { message: "Lecture du profil impossible", cause: error });
  return { name: [data?.first_name, data?.last_name].filter(Boolean).join(" "), email: user.email ?? "" };
}
