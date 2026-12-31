// @vitest-environment node
// Ouvrir un don, envoyer son reçu, le relire : les services sans base ni réseau. Les règles de la
// base et les routes sont dans tests/integration/payments/.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { donationLimits } from "@/constants/limits";
import type { CurrentUser } from "@/lib/auth/current-user";
import { createReceiptToken } from "@/lib/payments/receipt-link";
import type { SaspayConfig } from "@/lib/payments/config";
import { AppError } from "@/lib/security/errors";

import { createFakeDb } from "./fake-db";

const db = await vi.hoisted(async () => (await import("./fake-db")).createFakeDb());
const session = vi.hoisted(() => vi.fn());
const audit = vi.hoisted(() => vi.fn());
const human = vi.hoisted(() => vi.fn());
const rateLimit = vi.hoisted(() => vi.fn());
const currentUser = vi.hoisted(() => vi.fn<() => Promise<CurrentUser | null>>());
const recheck = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabase: () => db }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabase: async () => db }));
vi.mock("@/lib/payments/saspay", () => ({ createCheckoutSession: session }));
vi.mock("@/lib/security/audit", () => ({ recordAudit: audit }));
vi.mock("@/services/auth/limits", () => ({ assertHuman: human }));
vi.mock("@/services/security/rate-limit-store", () => ({ consumeRateLimit: rateLimit }));
vi.mock("@/lib/auth/current-user", () => ({ getCurrentUser: currentUser }));
vi.mock("@/services/payments/settle", () => ({ recheckDonation: recheck }));

const { createDonation, donationLink, donationsOpen, newReference } = await import("@/services/payments/create");
const { alertTeam, receiptEmail, sendReceipt } = await import("@/services/payments/emails");
const { followDonation, listMyDonations, readDonation, readDonorPrefill } = await import("@/services/payments/read");

const config: SaspayConfig = { apiUrl: "http://127.0.0.1:1/api/v1", secretKey: "k", webhookSecret: "s", mode: "local" };
const headers = new Headers();
const input = {
  name: "Awa Diatta",
  email: "awa@example.test",
  method: "mobileMoney" as const,
  amount: 5000,
  locale: "fr" as const,
  captchaToken: "jeton",
};

beforeEach(() => {
  vi.clearAllMocks();
  db.reset();
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.plantelemonde.com");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "cle-de-test");
  vi.stubEnv("IP_HASH_SALT", "sel-de-test-unitaire");
  vi.stubEnv("CONTACT_NOTIFICATION_TO", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  rateLimit.mockResolvedValue({ allowed: true, remaining: 1, retryAfterSeconds: 0 });
  session.mockResolvedValue({ sessionId: "session-1", checkoutUrl: "https://pay.saspay.me/x" });
});

describe("ouvrir un don", () => {
  const open = () => createDonation(input, "awa", headers, config);
  const inserted = () => db.answer("donations", { data: { id: "don-1" } });

  it("enregistre le don puis la transaction, journalise et rend l'adresse de paiement", async () => {
    inserted();

    await expect(open()).resolves.toEqual({ checkoutUrl: "https://pay.saspay.me/x" });

    expect(human).toHaveBeenCalledWith("jeton", headers);
    const [[donation]] = db.args("donations", "insert") as [[Record<string, unknown>]];
    expect(donation).toMatchObject({ user_id: "awa", amount_minor: 500_000, currency: "XOF", donor_email: input.email });
    const [request] = session.mock.calls[0]!.slice(1) as [{ returnUrl: string; description: string; country?: string }];
    expect(request.returnUrl).toMatch(/^https:\/\/www\.plantelemonde\.com\/fr\/sponsoring\/retour\?ref=DON-[A-Z0-9]{16}&t=/);
    expect(request.description).toBe(`Sponsoring PlanteleMonde ${donation.tx_ref as string}`);
    expect(request.country).toBe("SN");
    expect(db.args("payment_transactions", "insert")[0]![0]).toMatchObject({
      donation_id: "don-1",
      provider_session_id: "session-1",
      expected_amount_minor: 500_000,
    });
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "donation.created", entityId: "don-1" }));
  });

  it("n'écrit rien quand les dons sont fermés", async () => {
    await expect(createDonation(input, null, headers, null)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(db.calls).toEqual([]);
  });

  it("n'écrit rien quand la limite par adresse est atteinte", async () => {
    rateLimit.mockResolvedValue({ allowed: false, remaining: 0, retryAfterSeconds: 90 });

    await expect(open()).rejects.toMatchObject({ code: "RATE_LIMITED", retryAfterSeconds: 90 });
    expect(rateLimit.mock.calls[0]![0]).not.toContain(input.email);
    expect(db.calls).toEqual([]);
  });

  it("n'appelle pas SasPay si le don ne peut pas être enregistré", async () => {
    db.answer("donations", { error: { message: "panne" } });

    await expect(open()).rejects.toMatchObject({ code: "INTERNAL" });
    expect(session).not.toHaveBeenCalled();
  });

  it("marque le don échoué quand SasPay refuse d'ouvrir la page", async () => {
    inserted();
    session.mockRejectedValue(new AppError("SERVICE_UNAVAILABLE"));

    await expect(open()).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(db.args("donations", "update")).toEqual([[{ status: "failed" }]]);
  });

  it("n'envoie personne payer un don dont la transaction n'est pas enregistrée", async () => {
    inserted();
    db.answer("payment_transactions", { error: { message: "panne" } });

    await expect(open()).rejects.toMatchObject({ code: "INTERNAL" });
  });

  it("n'ouvre la page de don qu'avec une configuration", () => {
    vi.stubEnv("SASPAY_SECRET_KEY", "");
    expect(donationsOpen()).toBe(false);

    vi.stubEnv("SASPAY_SECRET_KEY", "sk_test_a");
    vi.stubEnv("SASPAY_WEBHOOK_SECRET", "s");
    expect(donationsOpen()).toBe(true);
  });

  it("donne des références distinctes et des liens dans la langue", () => {
    expect(newReference()).toMatch(/^DON-[A-Z0-9]{16}$/);
    expect(newReference()).not.toBe(newReference());
    expect(donationLink("/sponsoring/recu", "en", "DON-AAAAAAAAAAAAAAAA")).toMatch(
      /^https:\/\/www\.plantelemonde\.com\/en\/sponsor\/receipt\?ref=DON-AAAAAAAAAAAAAAAA&t=\d+\./,
    );
  });
});

describe("le reçu par e-mail", () => {
  const details = {
    donorName: "Awa Diatta",
    donorEmail: "awa@example.test",
    locale: "fr",
    txRef: "DON-AAAAAAAAAAAAAAAA",
    amountMinor: 500_000,
    currency: "XOF",
    number: 7,
    issuedAt: "2026-12-23T10:00:00Z",
  };
  const claimed = {
    data: {
      number: 7,
      issued_at: details.issuedAt,
      donations: {
        donor_name: details.donorName,
        donor_email: details.donorEmail,
        locale: "en",
        tx_ref: details.txRef,
        amount_minor: details.amountMinor,
        currency: details.currency,
      },
    },
  };

  it.each([
    ["fr", "Votre reçu PLM-2026-000007 / Your receipt PLM-2026-000007", /^Bonjour Awa Diatta,/],
    ["en", "Your receipt PLM-2026-000007 / Votre reçu PLM-2026-000007", /^Hello Awa Diatta,/],
    ["ar", "Votre reçu PLM-2026-000007 / Your receipt PLM-2026-000007", /^Bonjour/],
  ])("est bilingue, la langue « %s » d'abord quand elle existe", (locale, subject, start) => {
    const mail = receiptEmail({ ...details, locale });

    expect(mail.to).toBe(details.donorEmail);
    expect(mail.subject).toBe(`${subject} — PlanteleMonde`);
    expect(mail.text).toMatch(start);
    expect(mail.text).toContain("Merci pour votre sponsoring");
    expect(mail.text).toContain("Thank you for your sponsorship");
    expect(mail.text).toContain("23 décembre 2026");
    expect(mail.text).toContain("December 23, 2026");
    expect(mail.text).toContain("/fr/sponsoring/recu?ref=");
    expect(mail.text).toContain("/en/sponsor/receipt?ref=");
    expect(mail.text).not.toContain("PlantèleMonde");
  });

  it("part une fois, quand l'envoi a pu être réservé", async () => {
    const send = vi.fn<(mail: { to: string; subject: string }) => Promise<void>>(async () => {});
    db.answer("receipts", claimed);

    await sendReceipt("don-1", { send });

    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0]![0].subject).toContain("Your receipt");
  });

  it("ne part pas une seconde fois, ni sans réservation", async () => {
    const send = vi.fn();
    db.answer("receipts", { data: null }, { error: { message: "panne" } });

    await sendReceipt("don-1", { send });
    await sendReceipt("don-1", { send });

    expect(send).not.toHaveBeenCalled();
  });

  it("rend la réservation quand l'envoi échoue", async () => {
    db.answer("receipts", claimed);

    await sendReceipt("don-1", { send: async () => Promise.reject(new Error("refusé")) });

    expect(db.args("receipts", "update").at(-1)).toEqual([{ emailed_at: null }]);
  });

  it("attend un service d'e-mail configuré sans rien réserver", async () => {
    await sendReceipt("don-1", null);

    expect(db.calls).toEqual([]);
  });

  it("alerte l'équipe sans aucune donnée du donateur", async () => {
    const send = vi.fn<(mail: { to: string; text: string; subject: string }) => Promise<void>>(async () => {});
    const alert = { kind: "donation" as const, txRef: details.txRef, reason: "montant différent", expected: "5 000", received: "50" };

    await alertTeam(alert, { send });
    vi.stubEnv("CONTACT_NOTIFICATION_TO", "tresorerie@example.test");
    await alertTeam(alert, { send });
    await alertTeam(alert, { send: async () => Promise.reject(new Error("refusé")) });
    await alertTeam(alert, null);

    expect(send.mock.calls.map(([mail]) => mail.to)).toEqual(["plantelemonde@gmail.com", "tresorerie@example.test"]);
    expect(send.mock.calls[0]![0].text).not.toContain("Awa");
  });
});

describe("relire un don", () => {
  const ref = "DON-AAAAAAAAAAAAAAAA";
  const row = (changes: Record<string, unknown> = {}) => ({
    data: {
      id: "don-1",
      user_id: "awa",
      tx_ref: ref,
      status: "succeeded",
      amount_minor: 500_000,
      currency: "XOF",
      created_at: "2026-12-23T10:00:00Z",
      donor_name: "Awa",
      receipts: { number: 7, issued_at: "2026-12-23T10:05:00Z" },
      ...changes,
    },
  });
  const token = () => createReceiptToken(ref, Math.floor(Date.now() / 1000) + 60);

  it("rend le don à son compte ou au porteur du lien, et à personne d'autre", async () => {
    db.answer("donations", row(), row({ receipts: [] }), row(), row({ user_id: null }), { data: null });

    await expect(readDonation({ txRef: ref, token: undefined, userId: "awa" })).resolves.toMatchObject({
      status: "succeeded",
      receipt: { number: 7 },
    });
    await expect(readDonation({ txRef: ref, token: token(), userId: null })).resolves.toMatchObject({ receipt: null });
    await expect(readDonation({ txRef: ref, token: undefined, userId: "binta" })).resolves.toBeNull();
    await expect(readDonation({ txRef: ref, token: undefined, userId: null })).resolves.toBeNull();
    await expect(readDonation({ txRef: ref, token: token(), userId: null })).resolves.toBeNull();
  });

  it("répond « indisponible » quand la base ne répond pas", async () => {
    db.answer("donations", { error: { message: "panne" } });

    await expect(readDonation({ txRef: ref, token: token(), userId: null })).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
    });
  });

  it("repose la question à SasPay tant que le don attend, puis relit la base", async () => {
    db.answer("donations", row({ status: "pending", receipts: null }), row());

    await expect(followDonation({ txRef: ref, token: token(), userId: null }, headers)).resolves.toMatchObject({
      status: "succeeded",
    });
    expect(recheck).toHaveBeenCalledWith("don-1", ref, headers);
  });

  it("rend l'état en base quand SasPay est injoignable", async () => {
    db.answer("donations", row({ status: "failed", receipts: null }));
    recheck.mockRejectedValue(new Error("injoignable"));

    await expect(followDonation({ txRef: ref, token: token(), userId: null }, headers)).resolves.toMatchObject({
      status: "failed",
    });
  });

  it("garde ce qu'il a lu si la relecture ne rend rien", async () => {
    db.answer("donations", row({ status: "pending", receipts: null }), { data: null });

    await expect(followDonation({ txRef: ref, token: token(), userId: null }, headers)).resolves.toMatchObject({
      status: "pending",
    });
  });

  it("ne demande rien à SasPay pour un don réglé, ni pour un accès refusé", async () => {
    db.answer("donations", row(), row({ status: "pending" }));

    await followDonation({ txRef: ref, token: token(), userId: null }, headers);
    await expect(followDonation({ txRef: ref, token: undefined, userId: null }, headers)).resolves.toBeNull();

    expect(recheck).not.toHaveBeenCalled();
  });

  it("liste ses propres dons, page par page", async () => {
    const rows = Array.from({ length: donationLimits.pageSize + 1 }, () => row().data);
    db.answer("donations", { data: rows }, { data: rows.slice(0, 2) }, { error: { message: "panne" } });

    const first = await listMyDonations("awa");
    const second = await listMyDonations("awa", 2);

    expect(first).toMatchObject({ hasMore: true });
    expect(first.items).toHaveLength(donationLimits.pageSize);
    expect(second).toMatchObject({ hasMore: false });
    expect(db.args("donations", "eq")[0]).toEqual(["user_id", "awa"]);
    expect(db.args("donations", "range")).toEqual([[0, 20], [20, 40]]);
    await expect(listMyDonations("awa")).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("préremplit le formulaire d'une personne connectée seulement", async () => {
    currentUser.mockResolvedValue(null);
    await expect(readDonorPrefill()).resolves.toBeNull();

    currentUser.mockResolvedValue({ id: "awa", email: "awa@example.test" } as CurrentUser);
    db.answer("profiles", { data: { first_name: "Awa", last_name: "Diatta" } }, { data: null }, { error: { message: "panne" } });

    await expect(readDonorPrefill()).resolves.toEqual({ name: "Awa Diatta", email: "awa@example.test" });
    await expect(readDonorPrefill()).resolves.toEqual({ name: "", email: "awa@example.test" });
    await expect(readDonorPrefill()).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("n'a pas de base commune entre deux essais", () => {
    expect(createFakeDb().calls).toEqual([]);
  });
});
