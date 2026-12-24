// @vitest-environment node
// Montants, signature, lien signé, configuration, client SasPay et schémas : sans base ni réseau.
import { createHmac } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { donationLimits } from "@/constants/limits";
import { paymentMethods } from "@/constants/features";
import { getSaspayConfig, saspayUrls, type SaspayConfig } from "@/lib/payments/config";
import { isPlausibleConversion } from "@/lib/payments/conversion";
import {
  currencyOfMethod,
  formatMoney,
  formatReceiptNumber,
  offeredMethods,
  parseDecimalToMinor,
  toDecimalString,
  toMinor,
} from "@/lib/payments/money";
import { createReceiptToken, isReceiptTokenValid } from "@/lib/payments/receipt-link";
import { createCheckoutSession, getCheckoutSession, getCheckoutState, verifyTransaction } from "@/lib/payments/saspay";
import { signWebhook, signatureToleranceSeconds, verifyWebhookSignature } from "@/lib/payments/verify-signature";
import {
  amountBounds,
  chosenAmount,
  donationFormSchema,
  donationLookupSchema,
  donationPageSchema,
  donationRequestSchema,
  isAllowedAmount,
  webhookEventSchema,
} from "@/lib/validations/donation";

const timing = vi.hoisted(() => vi.fn());
vi.mock("node:crypto", async (original) => {
  const crypto = await original<typeof import("node:crypto")>();
  timing.mockImplementation(crypto.timingSafeEqual);
  return { ...crypto, timingSafeEqual: timing };
});

beforeEach(() => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "cle-de-test");
  vi.stubEnv("IP_HASH_SALT", "sel-de-test-unitaire");
  vi.stubEnv("SASPAY_SECRET_KEY", "sk_test_abc");
  vi.stubEnv("SASPAY_WEBHOOK_SECRET", "secret");
  vi.stubEnv("SASPAY_API_URL", "");
  vi.stubEnv("VERCEL_ENV", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  timing.mockClear();
});

describe("montants", () => {
  it("passe des unités aux centièmes, et à la chaîne attendue par SasPay", () => {
    expect(toMinor(5000)).toBe(500_000);
    expect(toMinor(19.99)).toBe(1999);
    expect(toDecimalString(500_000)).toBe("5000.00");
    expect(toDecimalString(1905)).toBe("19.05");
  });

  it.each([
    ["5000.00", 500_000],
    ["5000", 500_000],
    ["19.5", 1950],
    ["0.07", 7],
    ["1e3", null],
    ["-5", null],
    ["5,00", null],
    ["5.001", null],
    ["", null],
    [5000, null],
    [undefined, null],
  ])("relit %j en %j", (value, expected) => {
    expect(parseDecimalToMinor(value)).toBe(expected);
  });

  it("affiche la devise de la langue, avec les centimes seulement s'il y en a", () => {
    expect(formatMoney(1_000_000, "XOF", "fr").replace(/\s/g, " ")).toBe("10 000 F CFA");
    expect(formatMoney(2500, "USD", "en")).toBe("$25");
    expect(formatMoney(2550, "USD", "en")).toBe("$25.50");
  });

  it("numérote un reçu avec son année d'émission", () => {
    expect(formatReceiptNumber(42, "2027-01-02T10:00:00Z")).toBe("PLM-2027-000042");
  });

  it("paie la carte en dollars et le Mobile Money en francs CFA, sans PayPal", () => {
    expect(currencyOfMethod).toEqual({ card: "USD", mobileMoney: "XOF" });
    expect(offeredMethods).toEqual(["card", "mobileMoney"]);
    expect(paymentMethods.paypal).toBe(false);
  });
});

describe("montant converti par SasPay", () => {
  const xof = (units: number) => ({ currency: "XOF", amountMinor: toMinor(units) });
  const usd = (units: number) => ({ currency: "USD", amountMinor: toMinor(units) });

  // Les deux conversions relevées en bac à sable le 24 décembre 2026.
  it.each([
    ["des francs payés par carte", xof(2000), usd(3.34)],
    ["des dollars payés en francs", usd(5), xof(3000)],
  ])("admet %s", (_name, chosen, paid) => {
    expect(isPlausibleConversion(chosen, paid)).toBe(true);
  });

  it.each([
    ["la même devise", xof(2000), xof(100)],
    ["une autre devise", xof(2000), { currency: "GNF", amountMinor: 200_000 }],
    ["un montant trop faible", usd(5), xof(2000)],
    ["un montant trop fort", usd(5), xof(4000)],
    ["un montant nul", xof(2000), usd(0)],
  ])("refuse %s", (_name, chosen, paid) => {
    expect(isPlausibleConversion(chosen, paid)).toBe(false);
  });
});

describe("signature d'un webhook", () => {
  const body = '{"event":"transaction.success"}';
  const now = 1_800_000_000;
  const signed = (timestamp = now, secret = "secret") =>
    new Headers({
      "x-webhook-timestamp": String(timestamp),
      "x-webhook-signature": createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex"),
    });

  it("accepte la signature documentée : HMAC de « horodatage.corps »", () => {
    expect(signWebhook(body, String(now), "secret")).toBe(signed().get("x-webhook-signature"));
    expect(verifyWebhookSignature(body, signed(), "secret", now)).toBe(true);
    expect(timing).toHaveBeenCalledOnce();
  });

  it("compare à temps constant aussi quand la signature est fausse", () => {
    expect(verifyWebhookSignature(body, signed(now, "autre"), "secret", now)).toBe(false);
    expect(timing).toHaveBeenCalledOnce();
  });

  it.each([
    ["un corps modifié", `${body} `, signed(), "secret"],
    ["aucun en-tête", body, new Headers(), "secret"],
    ["pas d'horodatage", body, new Headers({ "x-webhook-signature": "a" }), "secret"],
    ["un horodatage illisible", body, new Headers({ "x-webhook-signature": "a", "x-webhook-timestamp": "hier" }), "secret"],
    ["une signature trop courte", body, new Headers({ "x-webhook-signature": "a", "x-webhook-timestamp": String(now) }), "secret"],
    ["aucun secret configuré", body, signed(), undefined],
  ])("refuse %s", (_name, received, headers, secret) => {
    expect(verifyWebhookSignature(received, headers, secret, now)).toBe(false);
  });

  it("refuse un envoi trop vieux ou venu du futur, et prend l'heure du serveur par défaut", () => {
    const limit = signatureToleranceSeconds;
    expect(verifyWebhookSignature(body, signed(now - limit), "secret", now)).toBe(true);
    expect(verifyWebhookSignature(body, signed(now - limit - 1), "secret", now)).toBe(false);
    expect(verifyWebhookSignature(body, signed(now + limit + 1), "secret", now)).toBe(false);
    expect(verifyWebhookSignature(body, signed(Math.floor(Date.now() / 1000)), "secret")).toBe(true);
  });
});

describe("lien signé d'un don", () => {
  const ref = "DON-AAAAAAAAAAAAAAAA";

  it("vaut pour sa référence, jusqu'à son terme", () => {
    const token = createReceiptToken(ref, 2000);

    expect(isReceiptTokenValid(token, ref, 2000)).toBe(true);
    expect(isReceiptTokenValid(token, ref, 2001)).toBe(false);
    expect(isReceiptTokenValid(token, "DON-BBBBBBBBBBBBBBBB", 1000)).toBe(false);
    expect(isReceiptTokenValid(`3000.${token.split(".")[1]}`, ref, 1000)).toBe(false);
    expect(timing).toHaveBeenCalled();
  });

  it.each([undefined, null, "", "abc", "2000.court"])("refuse %j", (token) => {
    expect(isReceiptTokenValid(token, ref, 1000)).toBe(false);
  });

  it("change avec la clé du serveur", () => {
    const token = createReceiptToken(ref, 4_000_000_000);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "autre-cle");

    expect(isReceiptTokenValid(token, ref)).toBe(false);
  });
});

describe("configuration de SasPay", () => {
  it("prend le bac à sable par défaut, et l'adresse réelle quand elle est donnée", () => {
    expect(getSaspayConfig()).toMatchObject({ apiUrl: saspayUrls.sandbox, mode: "sandbox" });

    vi.stubEnv("SASPAY_SECRET_KEY", "sk_live_abc");
    vi.stubEnv("SASPAY_API_URL", `${saspayUrls.live}/`);
    vi.stubEnv("VERCEL_ENV", "production");
    expect(getSaspayConfig()).toMatchObject({ apiUrl: saspayUrls.live, mode: "live" });
  });

  it("accepte le faux serveur des essais, seulement sur cet ordinateur", () => {
    vi.stubEnv("SASPAY_API_URL", "http://127.0.0.1:4010/api/v1");

    expect(getSaspayConfig()?.mode).toBe("local");
  });

  it.each([
    ["sans clé", { SASPAY_SECRET_KEY: "" }],
    ["sans secret de webhook", { SASPAY_WEBHOOK_SECRET: "" }],
    ["avec une adresse inconnue", { SASPAY_API_URL: "https://api.saspay.example/api/v1" }],
    ["avec l'adresse d'essai en production", { VERCEL_ENV: "production" }],
    ["avec une clé d'essai sur l'adresse réelle", { SASPAY_API_URL: saspayUrls.live }],
    ["avec une clé réelle sur l'adresse d'essai", { SASPAY_SECRET_KEY: "sk_live_abc" }],
  ])("reste fermée %s", (_name, env) => {
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);

    expect(getSaspayConfig()).toBeNull();
  });
});

describe("client SasPay", () => {
  const config: SaspayConfig = {
    apiUrl: saspayUrls.sandbox,
    secretKey: "sk_test_tres_secret",
    webhookSecret: "secret",
    mode: "sandbox",
  };
  const id = "0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a01";
  const other = "0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a02";
  const request = {
    amountMinor: 500_000,
    currency: "XOF",
    customerName: "Awa",
    customerEmail: "awa@example.test",
    description: "Don",
    returnUrl: "https://www.plantelemonde.com/fr/don/retour",
    country: "SN",
    metadata: { tx_ref: "DON-AAAAAAAAAAAAAAAA" },
    expiresAt: new Date("2027-01-01T00:00:00Z"),
  };

  const answer = (data: unknown, status = 200) => {
    const spy = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
      async () => new Response(typeof data === "string" ? data : JSON.stringify(data), { status }),
    );
    vi.stubGlobal("fetch", spy);
    return spy;
  };
  const wrapped = (data: unknown) => ({ success: true, data, code: 200 });

  it("ouvre une page de paiement avec la clé en en-tête et le montant en texte", async () => {
    const fetchSpy = answer(wrapped({ id, checkout_url: "https://sandbox-checkout.saspay.me/x" }), 201);

    await expect(createCheckoutSession(config, request)).resolves.toEqual({
      sessionId: id,
      checkoutUrl: "https://sandbox-checkout.saspay.me/x",
    });

    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(url).toBe(`${saspayUrls.sandbox}/checkout-sessions/`);
    expect(init).toMatchObject({ method: "POST", redirect: "error" });
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer sk_test_tres_secret");
    expect(JSON.parse(String(init.body))).toMatchObject({ amount: "5000.00", country: "SN", expires_at: "2027-01-01T00:00:00.000Z" });
    // La personne paie exactement son don : les frais sont pris dessus.
    expect(JSON.parse(String(init.body))).toMatchObject({ fee_charge_mode: "DEDUCTED" });
  });

  it("n'envoie pas de pays quand il n'y en a pas", async () => {
    const fetchSpy = answer({ id, checkout_url: "https://pay.saspay.me/x" });

    await createCheckoutSession(config, { ...request, country: undefined });

    expect(JSON.parse(String(fetchSpy.mock.calls[0]![1].body))).not.toHaveProperty("country");
  });

  it.each([
    "https://pirate.example/x",
    "http://pay.saspay.me/x",
    "https://saspay.me.pirate.example/x",
    "http://localhost:4010/pay/x",
  ])("n'envoie personne vers %s", async (checkoutUrl) => {
    answer(wrapped({ id, checkout_url: checkoutUrl }));

    await expect(createCheckoutSession(config, request)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("accepte une adresse de cet ordinateur avec le faux serveur seulement", async () => {
    answer(wrapped({ id, checkout_url: "http://127.0.0.1:4010/pay/x" }));

    await expect(createCheckoutSession({ ...config, mode: "local" }, request)).resolves.toMatchObject({ sessionId: id });
  });

  it.each([
    ["une erreur", () => answer({ success: false, error: "non", code: "x" }, 401)],
    ["un succès démenti", () => answer({ success: false, data: null }, 200)],
    ["une réponse illisible", () => answer("<html>", 200)],
    ["une réponse incomplète", () => answer(wrapped({ id: "pas-un-uuid" }))],
    ["aucune réponse", () => vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("coupé"))))],
  ])("répond « indisponible » sur %s, sans jamais dire la clé", async (_name, arrange) => {
    arrange();

    const error = await getCheckoutState(config, id).then(
      () => null,
      (reason: Error) => reason,
    );

    expect(error).toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(`${error?.message} ${JSON.stringify(error)}`).not.toContain("sk_test_tres_secret");
  });

  it("lit l'état d'une page de paiement", async () => {
    answer(wrapped({ status: "PAID", transaction_id: other }));
    await expect(getCheckoutState(config, id)).resolves.toEqual({ status: "PAID", transactionId: other });

    answer(wrapped({ status: "PENDING" }));
    await expect(getCheckoutState(config, id)).resolves.toEqual({ status: "PENDING", transactionId: null });
  });

  it("relit le montant et la devise demandés à l'ouverture d'une page", async () => {
    const fetchSpy = answer(wrapped({ id, amount: "2000.00", currency: "XOF", status: "PAID" }));

    await expect(getCheckoutSession(config, id)).resolves.toEqual({ amountMinor: 200_000, currency: "XOF" });
    expect(fetchSpy.mock.calls[0]![0]).toBe(`${saspayUrls.sandbox}/checkout-sessions/${id}/`);
  });

  it("vérifie une transaction et n'en garde ni nom ni numéro", async () => {
    answer(
      wrapped({
        id,
        status: "SUCCESS",
        requested_amount: "5000.00",
        currency: "XOF",
        description: "Don DON-X",
        transaction_type: "PAIEMENT",
        flow_direction: "INBOUND",
        network_code: "wave_sn",
        customer_name: "Awa",
        operation_msisdn: "221770000000",
      }),
    );

    const verified = await verifyTransaction(config, id);

    expect(verified).toMatchObject({ status: "SUCCESS", amountMinor: 500_000, currency: "XOF", method: "wave_sn" });
    expect(Object.keys(verified.payload).sort()).toEqual(["currency", "id", "network_code", "requested_amount", "status"]);
  });

  it("lit le montant demandé sous « amounts », et laisse vide ce qui manque", async () => {
    answer(wrapped({ id, status: "SUCCESS", amounts: { requested: "12.50" } }));

    await expect(verifyTransaction(config, id)).resolves.toMatchObject({
      status: "SUCCESS",
      amountMinor: 1250,
      currency: null,
      description: "",
      method: null,
    });
  });

  it.each([
    ["un retrait", { transaction_type: "RETRAIT" }],
    ["un paiement sortant", { flow_direction: "OUTBOUND" }],
  ])("ne prend pas %s pour un encaissement", async (_name, changes) => {
    answer(wrapped({ id, status: "SUCCESS", ...changes }));

    await expect(verifyTransaction(config, id)).resolves.toMatchObject({ status: "OTHER" });
  });

  it("refuse la réponse portant sur une autre transaction", async () => {
    answer(wrapped({ id: other, status: "SUCCESS" }));

    await expect(verifyTransaction(config, id)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});

describe("schémas d'un don", () => {
  const values = { name: "  Awa  Diatta ", email: "AWA@example.test", method: "mobileMoney", amount: 5000, locale: "fr" };

  it("nettoie le nom, et refuse tout champ en trop", () => {
    expect(donationRequestSchema.parse(values)).toMatchObject({ name: "Awa Diatta", amount: 5000 });
    expect(donationRequestSchema.safeParse({ ...values, currency: "USD" }).success).toBe(false);
    expect(donationRequestSchema.safeParse({ ...values, status: "succeeded" }).success).toBe(false);
  });

  it.each([
    [{ name: "" }, "name", "required"],
    [{ name: "a".repeat(donationLimits.nameMax + 1) }, "name", "nameTooLong"],
    [{ email: "awa" }, "email", "emailInvalid"],
    [{ amount: 499 }, "amount", "amountRange"],
    [{ amount: 2_000_001 }, "amount", "amountRange"],
  ])("refuse %j", (changes, field, message) => {
    const result = donationRequestSchema.safeParse({ ...values, ...changes });

    expect(result.error?.issues[0]).toMatchObject({ path: [field], message });
  });

  it("borne chaque devise", () => {
    expect(amountBounds("card")).toEqual({ currency: "USD", min: 2, max: 5000 });
    expect(isAllowedAmount("card", 2)).toBe(true);
    expect(isAllowedAmount("card", 1)).toBe(false);
    expect(isAllowedAmount("mobileMoney", 500.5)).toBe(false);
  });

  it.each([
    [{ method: "mobileMoney", preset: 2, custom: "" }, 10_000],
    [{ method: "card", preset: 2, custom: "" }, 25],
    [{ method: "card", preset: 2, custom: " 1 000 " }, 1000],
    [{ method: "card", preset: null, custom: "" }, null],
    [{ method: "card", preset: 9, custom: "" }, null],
    [{ method: "card", preset: 1, custom: "12,5" }, null],
  ] as const)("montant choisi pour %j : %j", (choice, expected) => {
    expect(chosenAmount(choice)).toBe(expected);
  });

  it("signale un montant impossible sur le champ libre", () => {
    const form = { name: "Awa", email: "awa@example.test", method: "card", preset: null, custom: "1" };

    expect(donationFormSchema.safeParse(form).error?.issues[0]).toMatchObject({ path: ["custom"], message: "amountRange" });
    expect(donationFormSchema.safeParse({ ...form, custom: "20" }).success).toBe(true);
  });

  it("n'accepte qu'une référence bien formée, une page raisonnable et un événement lisible", () => {
    expect(donationLookupSchema.safeParse({ ref: "DON-AAAAAAAAAAAAAAAA" }).success).toBe(true);
    expect(donationLookupSchema.safeParse({ ref: "DON-' or 1=1" }).success).toBe(false);
    expect(donationPageSchema.parse({ page: "3" })).toEqual({ page: 3 });
    expect(donationPageSchema.parse({ page: "-1" })).toEqual({ page: 1 });
    expect(webhookEventSchema.safeParse({ event: "transaction.success", data: { id: "x", amount: 1 } }).success).toBe(true);
    expect(webhookEventSchema.safeParse({ data: {} }).success).toBe(false);
  });
});
