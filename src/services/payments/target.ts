import type { Money } from "@/lib/payments/conversion";
import type { Database } from "@/types/supabase";

export type Outcome =
  | "succeeded"
  | "failed"
  | "anomaly"
  | "duplicate_payment"
  | "closed_shop"
  | "pending"
  | "unchanged"
  | "unknown"
  | "ignored";

export type PaymentKind = Database["public"]["Enums"]["payment_kind"];

/** Ce qu'un type de paiement a de propre. Le reste (vérifier, comparer, journaliser) est commun. */
export type PaymentTarget = {
  /** Préfixe des actions au journal d'audit. */
  entity: PaymentKind;
  /** La fonction de la base qui applique le verdict, sous verrou. */
  rpc: "settle_donation" | "settle_subscription";
  /** Dans l'alerte à l'équipe. */
  label: string;
  /** La pièce désignée par la référence, avec le montant demandé. */
  load(txRef: string): Promise<(Money & { id: string }) | null>;
  /** Ce qui suit un verdict. `false` : répondre en erreur, pour que SasPay représente l'événement. */
  followUp(id: string, outcome: Outcome, paid: boolean): Promise<boolean>;
  /** La page de paiement a expiré ou a été annulée sans paiement. */
  abandon(id: string): Promise<void>;
};
