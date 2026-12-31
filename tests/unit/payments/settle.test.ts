// @vitest-environment node
// La confirmation d'un don, sans base ni réseau : ce qui est vérifié avant d'écrire, comment un
// paiement est rattaché à son don, et ce que chaque état de transaction déclenche.
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SaspayConfig } from "@/lib/payments/config";
import type { VerifiedTransaction } from "@/lib/payments/saspay";

const db = await vi.hoisted(async () => (await import("./fake-db")).createFakeDb());
const rpc = vi.hoisted(() => vi.fn());
const verify = vi.hoisted(() => vi.fn());
const checkout = vi.hoisted(() => vi.fn());
const session = vi.hoisted(() => vi.fn());
const audit = vi.hoisted(() => vi.fn());
const sendReceipt = vi.hoisted(() => vi.fn());
const alertTeam = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabase: () => ({ from: db.from, rpc }) }));
vi.mock("@/lib/payments/saspay", () => ({ verifyTransaction: verify, getCheckoutState: checkout, getCheckoutSession: session }));
vi.mock("@/lib/security/audit", () => ({ recordAudit: audit }));
vi.mock("@/services/payments/emails", () => ({ sendReceipt, alertTeam }));

const { handleWebhook, recheckDonation } = await import("@/services/payments/settle");

const config: SaspayConfig = { apiUrl: "http://127.0.0.1:1/api/v1", secretKey: "k", webhookSecret: "s", mode: "local" };
const headers = new Headers();
const transactionId = "0b9c3b62-8d5a-4f4e-9a55-5d9b0c3f7a01";
const ref = "DON-AAAAAAAAAAAAAAAA";
const verified: VerifiedTransaction = {
  id: transactionId,
  status: "SUCCESS",
  amountMinor: 500_000,
  currency: "XOF",
  description: `Sponsoring PlanteleMonde ${ref}`,
  method: "wave_sn",
  payload: { requested_amount: "5000.00" },
};
const event = { event: "transaction.success", data: { id: transactionId, network: "wave_sn" } };
const donation = { data: { id: "don-1", amount_minor: 500_000, currency: "XOF" } };

/** La transaction est déjà connue ; la base répond `outcome`. */
function known(outcome: string) {
  db.answer("payment_transactions", { data: { tx_ref: ref, kind: "donation" } });
  db.answer("donations", donation);
  rpc.mockResolvedValue({ data: outcome, error: null });
}

beforeEach(() => {
  vi.clearAllMocks();
  db.reset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  verify.mockResolvedValue(verified);
});

describe("webhook : ce qui est ignoré ou refusé", () => {
  it.each([
    ["un autre événement", { event: "settlement.success", data: { id: transactionId } }],
    ["sans transaction", { event: "transaction.success", data: {} }],
    ["avec un identifiant qui n'en est pas un", { event: "transaction.success", data: { id: "../../admin" } }],
  ])("ignore %s sans rien demander à SasPay", async (_name, received) => {
    await expect(handleWebhook(received, headers, config)).resolves.toBe("ignored");
    expect(verify).not.toHaveBeenCalled();
  });

  it("répond en erreur sans configuration, pour que l'événement revienne", async () => {
    await expect(handleWebhook(event, headers, null)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });
});

describe("chaque état de la transaction", () => {
  it.each([
    ["succeeded", true, false, true],
    ["failed", true, false, false],
    ["anomaly", true, true, false],
    ["duplicate_payment", true, true, false],
    ["pending", false, false, false],
    ["unchanged", false, false, true],
  ] as const)("« %s » : journal %s, alerte %s, reçu %s", async (outcome, logged, alerted, receipt) => {
    known(outcome);

    await expect(handleWebhook(event, headers, config)).resolves.toBe(outcome);

    expect(audit).toHaveBeenCalledTimes(logged ? 1 : 0);
    if (logged) expect(audit.mock.calls[0]![0]).toMatchObject({ action: `donation.${outcome}`, entityId: "don-1" });
    expect(alertTeam).toHaveBeenCalledTimes(alerted ? 1 : 0);
    expect(sendReceipt).toHaveBeenCalledTimes(receipt ? 1 : 0);
  });

  it("répond en erreur quand le reçu n'a pas pu partir, pour que SasPay représente l'événement", async () => {
    known("succeeded");
    sendReceipt.mockResolvedValueOnce(false);

    await expect(handleWebhook(event, headers, config)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(audit).toHaveBeenCalledOnce();
  });

  it("n'envoie aucun reçu au rejeu d'un paiement échoué", async () => {
    verify.mockResolvedValue({ ...verified, status: "FAILED" });
    known("unchanged");

    await handleWebhook(event, headers, config);

    expect(sendReceipt).not.toHaveBeenCalled();
  });

  it("transmet à la base ce que SasPay a vérifié, jamais ce que dit le webhook", async () => {
    verify.mockResolvedValue({ ...verified, amountMinor: null, currency: null, method: null, payload: {} });
    known("anomaly");

    await handleWebhook(event, headers, config);

    expect(rpc).toHaveBeenCalledWith("settle_donation", expect.objectContaining({
      p_tx_ref: ref,
      p_status: "SUCCESS",
      p_amount_minor: 0,
      p_currency: "",
      p_method: "wave_sn",
    }));
    expect(alertTeam.mock.calls[0]![0]).toMatchObject({ received: "? ?" });
  });

  it("garde un moyen vide quand personne ne le connaît", async () => {
    verify.mockResolvedValue({ ...verified, method: null });
    known("pending");

    await handleWebhook({ event: "transaction.created", data: { id: transactionId } }, headers, config);

    expect(rpc.mock.calls[0]![1]).toMatchObject({ p_method: "" });
  });

  it.each([
    ["l'écriture", () => rpc.mockResolvedValue({ data: null, error: { message: "panne" } })],
    ["la relecture", () => db.answer("donations", { error: { message: "panne" } })],
  ])("échoue sans effet de bord quand %s échoue", async (_name, arrange) => {
    db.answer("payment_transactions", { data: { tx_ref: ref, kind: "donation" } });
    rpc.mockResolvedValue({ data: "succeeded", error: null });
    arrange();

    await expect(handleWebhook(event, headers, config)).rejects.toMatchObject({ code: "INTERNAL" });
    expect(sendReceipt).not.toHaveBeenCalled();
  });

  it("s'arrête là si le don a disparu", async () => {
    db.answer("payment_transactions", { data: { tx_ref: ref, kind: "donation" } });
    db.answer("donations", { data: null });
    rpc.mockResolvedValue({ data: "unknown", error: null });

    await expect(handleWebhook(event, headers, config)).resolves.toBe("unknown");
    expect(audit).not.toHaveBeenCalled();
  });
});

describe("montant converti par SasPay", () => {
  /** 5 000 F choisis sur le site, payés par carte. */
  const byCard = { ...verified, amountMinor: 835, currency: "USD", method: "card" };
  const opened = { amountMinor: 500_000, currency: "XOF" };

  function arrange(sessionId: string | null = "session-1") {
    verify.mockResolvedValue(byCard);
    db.answer("payment_transactions", { data: { tx_ref: ref, kind: "donation" } }, { data: sessionId ? { provider_session_id: sessionId } : null });
    db.answer("donations", donation);
    rpc.mockResolvedValue({ data: "succeeded", error: null });
    session.mockResolvedValue(opened);
    checkout.mockResolvedValue({ status: "PAID", transactionId });
  }

  it("le signale à la base quand la page du don désigne cette transaction, et le note au journal", async () => {
    arrange();

    await handleWebhook(event, headers, config);

    expect(rpc.mock.calls[0]![1]).toMatchObject({ p_amount_minor: 835, p_currency: "USD", p_converted: true });
    expect(audit.mock.calls[0]![0].metadata).toMatchObject({ chosenMinor: 500_000, chosenCurrency: "XOF" });
  });

  it.each([
    ["désigne une autre transaction", () => checkout.mockResolvedValue({ status: "PAID", transactionId: "autre" })],
    ["porte un autre montant", () => session.mockResolvedValue({ ...opened, amountMinor: 100 })],
    ["porte une autre devise", () => session.mockResolvedValue({ ...opened, currency: "USD" })],
  ])("ne le signale pas quand la page %s", async (_name, change) => {
    arrange();
    change();

    await handleWebhook(event, headers, config);

    expect(rpc.mock.calls[0]![1]).toMatchObject({ p_converted: false });
  });

  it("ne le signale pas sans page de paiement connue", async () => {
    arrange(null);

    await handleWebhook(event, headers, config);

    expect(rpc.mock.calls[0]![1]).toMatchObject({ p_converted: false });
    expect(session).not.toHaveBeenCalled();
  });

  it("n'interroge pas la page pour un paiement dans la devise choisie", async () => {
    known("succeeded");

    await handleWebhook(event, headers, config);

    expect(session).not.toHaveBeenCalled();
    expect(rpc.mock.calls[0]![1]).toMatchObject({ p_converted: false });
  });

  it("n'écrit rien quand la page ne peut pas être relue : l'événement reviendra", async () => {
    arrange();
    session.mockRejectedValue(new Error("injoignable"));

    await expect(handleWebhook(event, headers, config)).rejects.toThrow("injoignable");
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("rattacher un paiement à son don", () => {
  const row = (tx_ref: string, changes: Record<string, unknown> = {}) => ({
    tx_ref,
    kind: "donation",
    provider_session_id: `session-${tx_ref}`,
    expected_amount_minor: 100,
    currency: "USD",
    status: "failed",
    ...changes,
  });
  const recent = (rows: unknown[]) => db.answer("payment_transactions", { data: null }, { data: rows });

  it("interroge d'abord la référence du libellé, puis le même montant, puis les dons ouverts", async () => {
    recent([
      row("DON-BBBBBBBBBBBBBBBB"),
      row("DON-CCCCCCCCCCCCCCCC", { status: "pending" }),
      row("DON-DDDDDDDDDDDDDDDD", { expected_amount_minor: 500_000, currency: "XOF" }),
      row(ref),
      row("DON-EEEEEEEEEEEEEEEE", { provider_session_id: null }),
    ]);
    checkout.mockResolvedValue({ status: "PENDING", transactionId: null });

    await expect(handleWebhook(event, headers, config)).resolves.toBe("unknown");

    expect(checkout.mock.calls.map((call) => call[1])).toEqual([
      `session-${ref}`,
      "session-DON-DDDDDDDDDDDDDDDD",
      "session-DON-CCCCCCCCCCCCCCCC",
      "session-DON-BBBBBBBBBBBBBBBB",
    ]);
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "payment.unknown_transaction", entityId: transactionId }));
    expect(rpc).not.toHaveBeenCalled();
  });

  it("ne retient que la page de paiement qui désigne la transaction", async () => {
    verify.mockResolvedValue({ ...verified, description: "" });
    recent([row("DON-BBBBBBBBBBBBBBBB", { status: "pending" }), row(ref)]);
    checkout.mockImplementation(async (_config, session: string) => ({
      status: "PAID",
      transactionId: session === `session-${ref}` ? transactionId : "autre",
    }));
    db.answer("donations", donation);
    rpc.mockResolvedValue({ data: "succeeded", error: null });

    await expect(handleWebhook(event, headers, config)).resolves.toBe("succeeded");
    expect(rpc.mock.calls[0]![1]).toMatchObject({ p_tx_ref: ref });
  });

  it("n'interroge pas plus de 25 dons pour une transaction inconnue", async () => {
    recent(Array.from({ length: 40 }, (_, index) => row(`DON-${String(index).padStart(16, "0")}`)));
    checkout.mockResolvedValue({ status: "PENDING", transactionId: null });

    await handleWebhook(event, headers, config);

    expect(checkout).toHaveBeenCalledTimes(25);
  });

  it.each([
    ["la transaction connue", [{ error: { message: "panne" } }]],
    ["les dons récents", [{ data: null }, { error: { message: "panne" } }]],
  ])("échoue quand la lecture de %s échoue", async (_name, answers) => {
    db.answer("payment_transactions", ...answers);

    await expect(handleWebhook(event, headers, config)).rejects.toMatchObject({ code: "INTERNAL" });
  });
});

describe("revérifier un don depuis la page de retour", () => {
  const claimed = () => db.answer("payment_transactions", { data: [{ provider_session_id: "session-1" }] });
  const run = () => recheckDonation("don-1", ref, headers, config);

  it("vérifie la transaction que la page de paiement désigne", async () => {
    claimed();
    checkout.mockResolvedValue({ status: "PAID", transactionId });
    db.answer("donations", donation);
    rpc.mockResolvedValue({ data: "succeeded", error: null });

    sendReceipt.mockResolvedValueOnce(false);

    // Depuis la page de retour, un e-mail en échec ne fait pas échouer la vérification.
    await run();

    expect(verify).toHaveBeenCalledWith(config, transactionId);
    expect(sendReceipt).toHaveBeenCalledWith("don-1");
  });

  it.each(["EXPIRED", "CANCELLED"])("marque échoué un don dont la page est %s", async (status) => {
    claimed();
    checkout.mockResolvedValue({ status, transactionId: null });

    await run();

    expect(db.args("donations", "update")).toEqual([[{ status: "failed" }]]);
    expect(db.args("donations", "eq")).toContainEqual(["status", "pending"]);
  });

  it("attend tant que la page est ouverte", async () => {
    claimed();
    checkout.mockResolvedValue({ status: "PENDING", transactionId: null });

    await run();

    expect(db.args("donations", "update")).toEqual([]);
  });

  it("ne redemande pas à SasPay un don vérifié à l'instant, ni sans configuration", async () => {
    db.answer("payment_transactions", { data: [] });

    await run();
    await recheckDonation("don-1", ref, headers, null);

    expect(checkout).not.toHaveBeenCalled();
  });

  it("échoue quand la réservation de la vérification échoue", async () => {
    db.answer("payment_transactions", { error: { message: "panne" } });

    await expect(run()).rejects.toMatchObject({ code: "INTERNAL" });
  });
});
