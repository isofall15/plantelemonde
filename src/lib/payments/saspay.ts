import "server-only";

// Client de l'API SasPay (docs.saspay.me). Seuls les appels nécessaires : ouvrir une page de
// paiement, relire ce qu'elle demande et où elle en est, vérifier une transaction. Aucune donnée de
// carte ne passe ici.

import { z } from "zod";

import { AppError } from "@/lib/security/errors";

import type { SaspayConfig } from "./config";
import { parseDecimalToMinor, toDecimalString } from "./money";

const TIMEOUT_MS = 8000;

const id = z.uuid();
const optionalText = z.string().max(500).nullish();

const sessionSchema = z.object({ id, checkout_url: z.url().max(500) });
const sessionDetailSchema = z.object({ amount: z.string().max(40), currency: z.string().max(10) });
const sessionStatusSchema = z.object({
  status: z.string().max(40),
  transaction_id: id.nullish(),
});
const transactionSchema = z.object({
  id,
  status: z.string().max(40),
  requested_amount: optionalText,
  amounts: z.object({ requested: optionalText }).nullish(),
  currency: z.string().max(10).nullish(),
  description: optionalText,
  transaction_type: optionalText,
  flow_direction: optionalText,
  network_code: optionalText,
});

/** Ce qui est gardé de la réponse : ni numéro, ni nom, ni adresse. */
const keptFields = [
  "id",
  "reference",
  "status",
  "requested_amount",
  "debited_amount",
  "net_amount",
  "client_fee",
  "fee_charge_mode",
  "currency",
  "network_code",
  "country_code",
  "external_reference",
  "created_at",
  "updated_at",
] as const;

async function call<S extends z.ZodType>(
  config: SaspayConfig,
  path: string,
  schema: S,
  label: string,
  body?: object,
): Promise<{ data: z.output<S>; raw: Record<string, unknown> }> {
  // Ni la clé ni la réponse ne sont écrites dans les journaux : seulement l'appel et le code HTTP.
  const fail = (detail: string, cause?: unknown) =>
    new AppError("SERVICE_UNAVAILABLE", { message: `SasPay ${label} : ${detail}`, cause });

  let response: Response;
  try {
    response = await fetch(`${config.apiUrl}${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: `Bearer ${config.secretKey}`,
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
      redirect: "error",
    });
  } catch (error) {
    throw fail("injoignable", error);
  }

  const json = (await response.json().catch(() => null)) as unknown;
  const envelope = z.object({ success: z.boolean(), data: z.unknown() }).safeParse(json);
  if (!response.ok || (envelope.success && !envelope.data.success)) throw fail(`réponse ${response.status}`);

  const payload = envelope.success ? envelope.data.data : json;
  const parsed = schema.safeParse(payload);
  if (!parsed.success) throw fail("réponse illisible");
  return { data: parsed.data, raw: payload as Record<string, unknown> };
}

/** La page de paiement doit être chez SasPay : on n'envoie jamais la personne ailleurs. */
function isTrustedCheckoutUrl(url: string, config: SaspayConfig): boolean {
  const { protocol, hostname } = new URL(url);
  if (config.mode === "local") return hostname === "127.0.0.1" || hostname === "localhost";
  return protocol === "https:" && hostname.endsWith(".saspay.me");
}

export type CheckoutRequest = {
  amountMinor: number;
  currency: string;
  customerName: string;
  customerEmail: string;
  description: string;
  returnUrl: string;
  /** Pays présélectionné sur la page de paiement. */
  country?: string;
  metadata: Record<string, string>;
  expiresAt: Date;
};

export async function createCheckoutSession(
  config: SaspayConfig,
  request: CheckoutRequest,
): Promise<{ sessionId: string; checkoutUrl: string }> {
  const { data } = await call(config, "/checkout-sessions/", sessionSchema, "ouverture du paiement", {
    amount: toDecimalString(request.amountMinor),
    currency: request.currency,
    description: request.description,
    customer_email: request.customerEmail,
    customer_name: request.customerName,
    return_url: request.returnUrl,
    ...(request.country ? { country: request.country } : {}),
    metadata: request.metadata,
    expires_at: request.expiresAt.toISOString(),
    // La personne paie exactement son don, les frais sont pris dessus. SasPay ignore ce champ en
    // silence tant que le compte n'autorise pas l'API à choisir : le réglage du compte fait foi.
    fee_charge_mode: "DEDUCTED",
  });
  if (!isTrustedCheckoutUrl(data.checkout_url, config)) {
    throw new AppError("SERVICE_UNAVAILABLE", { message: "SasPay : adresse de paiement inattendue" });
  }
  return { sessionId: data.id, checkoutUrl: data.checkout_url };
}

/** Le montant et la devise demandés à l'ouverture : la page les garde, même après une conversion. */
export async function getCheckoutSession(
  config: SaspayConfig,
  sessionId: string,
): Promise<{ amountMinor: number | null; currency: string }> {
  const path = `/checkout-sessions/${encodeURIComponent(sessionId)}/`;
  const { data } = await call(config, path, sessionDetailSchema, "lecture de la page de paiement");
  return { amountMinor: parseDecimalToMinor(data.amount), currency: data.currency };
}

export type CheckoutState = { status: string; transactionId: string | null };

export async function getCheckoutState(config: SaspayConfig, sessionId: string): Promise<CheckoutState> {
  const path = `/checkout-sessions/${encodeURIComponent(sessionId)}/status/`;
  const { data } = await call(config, path, sessionStatusSchema, "état du paiement");
  return { status: data.status, transactionId: data.transaction_id ?? null };
}

export type VerifiedTransaction = {
  id: string;
  /** PENDING, SUCCESS, FAILED ou CANCELLED. Tout autre type ou sens que « encaissement » donne OTHER. */
  status: string;
  /** Montant demandé au donateur, hors frais. `null` s'il est illisible : rien n'est alors confirmé. */
  amountMinor: number | null;
  currency: string | null;
  description: string;
  method: string | null;
  payload: Record<string, unknown>;
};

export async function verifyTransaction(config: SaspayConfig, transactionId: string): Promise<VerifiedTransaction> {
  const path = `/payments/${encodeURIComponent(transactionId)}/verify/`;
  const { data, raw } = await call(config, path, transactionSchema, "vérification");
  if (data.id !== transactionId) {
    throw new AppError("SERVICE_UNAVAILABLE", { message: "SasPay : la vérification porte sur une autre transaction" });
  }

  const incoming =
    (data.transaction_type ?? "PAIEMENT") === "PAIEMENT" && (data.flow_direction ?? "INBOUND") === "INBOUND";
  return {
    id: data.id,
    status: incoming ? data.status : "OTHER",
    amountMinor: parseDecimalToMinor(data.requested_amount ?? data.amounts?.requested),
    currency: data.currency ?? null,
    description: data.description ?? "",
    method: data.network_code ?? null,
    payload: Object.fromEntries(
      keptFields.flatMap((field) => {
        const value = raw[field];
        return typeof value === "string" ? [[field, value.slice(0, 200)]] : [];
      }),
    ),
  };
}
