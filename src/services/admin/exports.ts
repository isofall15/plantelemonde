import "server-only";

// Exports CSV : bornés en lignes, inscrits au journal, les financiers après confirmation du mot de
// passe (route-policy.ts). La position exacte d'un arbre et l'identité du planteur n'y sont pas.

import { adminLimits } from "@/constants/limits";
import type { CurrentUser } from "@/lib/auth/current-user";
import { recordAudit } from "@/lib/security/audit";
import { toDecimalString } from "@/lib/payments/money";
import { toCsv } from "@/lib/utils/csv";
import { createServerSupabase } from "@/lib/supabase/server";
import type { ExportInput } from "@/lib/validations/admin-tools";
import { fromDatabase } from "@/services/plantations/errors";

import { assertAdmin } from "./access";

export const exportKinds = ["plantations", "donations", "subscriptions", "transactions"] as const;
export type ExportKind = (typeof exportKinds)[number];

/** La fin de la période est comprise : on s'arrête avant le lendemain. */
const after = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString();

type Filtered<Q> = { gte(column: string, value: string): Q; lt(column: string, value: string): Q };

function within<Q extends Filtered<Q>>(query: Q, column: string, { from, to }: ExportInput): Q {
  let narrowed = query;
  if (from) narrowed = narrowed.gte(column, `${from}T00:00:00Z`);
  if (to) narrowed = narrowed.lt(column, after(to));
  return narrowed;
}

async function build(kind: ExportKind, input: ExportInput): Promise<{ csv: string; rows: number }> {
  const supabase = await createServerSupabase();
  const limit = adminLimits.exportRows;
  const done = (header: string[], rows: (string | number | null)[][]) => ({ csv: toCsv(header, rows), rows: rows.length });

  switch (kind) {
    case "plantations": {
      const { data, error } = await within(
        supabase.from("plantations").select("id, status, tree_type_id, other_tree_label, country_code, city, planted_on, declared_at"),
        "declared_at",
        input,
      )
        .order("declared_at", { ascending: false })
        .limit(limit);
      if (error) throw fromDatabase(error);
      return done(
        ["id", "status", "tree_type_id", "other_tree_label", "country", "city", "planted_on", "declared_at"],
        data.map((r) => [r.id, r.status, r.tree_type_id, r.other_tree_label, r.country_code, r.city, r.planted_on, r.declared_at]),
      );
    }
    case "donations": {
      const { data, error } = await within(
        supabase.from("donations").select("tx_ref, donor_name, donor_email, amount_minor, currency, status, created_at, confirmed_at"),
        "created_at",
        input,
      )
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw fromDatabase(error);
      return done(
        ["reference", "sponsor", "email", "amount", "currency", "status", "created_at", "confirmed_at"],
        data.map((r) => [r.tx_ref, r.donor_name, r.donor_email, toDecimalString(r.amount_minor), r.currency, r.status, r.created_at, r.confirmed_at]),
      );
    }
    case "subscriptions": {
      const { data, error } = await within(
        supabase.from("shop_subscriptions").select("tx_ref, amount_minor, currency, status, period_start, expires_at, created_at, shops(name)"),
        "created_at",
        input,
      )
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw fromDatabase(error);
      return done(
        ["reference", "shop", "amount", "currency", "status", "period_start", "expires_at", "created_at"],
        data.map((r) => [r.tx_ref, r.shops?.name ?? "", toDecimalString(r.amount_minor), r.currency, r.status, r.period_start, r.expires_at, r.created_at]),
      );
    }
    case "transactions": {
      const { data, error } = await within(
        supabase
          .from("payment_transactions")
          .select("tx_ref, kind, provider_transaction_id, method, expected_amount_minor, confirmed_amount_minor, currency, status, created_at"),
        "created_at",
        input,
      )
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw fromDatabase(error);
      return done(
        ["reference", "kind", "provider_id", "method", "expected", "confirmed", "currency", "status", "created_at"],
        data.map((r) => [
          r.tx_ref,
          r.kind,
          r.provider_transaction_id,
          r.method,
          toDecimalString(r.expected_amount_minor),
          r.confirmed_amount_minor === null ? null : toDecimalString(r.confirmed_amount_minor),
          r.currency,
          r.status,
          r.created_at,
        ]),
      );
    }
  }
}

export async function exportCsv(
  actor: CurrentUser,
  kind: ExportKind,
  input: ExportInput,
  headers: Headers,
): Promise<{ filename: string; csv: string; rows: number }> {
  assertAdmin(actor);
  const { csv, rows } = await build(kind, input);
  await recordAudit({
    action: `export.${kind}`,
    entity: "export",
    entityId: kind,
    actorId: actor.id,
    headers,
    metadata: { rows, ...input },
  });
  return { filename: `plantelemonde-${kind === "donations" ? "sponsorings" : kind}-${new Date().toISOString().slice(0, 10)}.csv`, csv, rows };
}
