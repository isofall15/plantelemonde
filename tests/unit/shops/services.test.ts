// @vitest-environment node
// Les services des boutiques et des abonnements sans base ni réseau : ce qui est demandé à la base,
// ce qui est refusé, et ce qui est annulé quand une étape échoue. Les règles de la base et les
// routes sont dans tests/integration/.
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CurrentUser } from "@/lib/auth/current-user";
import type { SaspayConfig } from "@/lib/payments/config";
import { AppError } from "@/lib/security/errors";

const db = await vi.hoisted(async () => (await import("../payments/fake-db")).createFakeDb());
const storage = vi.hoisted(() => ({ upload: vi.fn(), remove: vi.fn() }));
const session = vi.hoisted(() => vi.fn());
const audit = vi.hoisted(() => vi.fn());
const revalidate = vi.hoisted(() => vi.fn());
const recheck = vi.hoisted(() => vi.fn());
const image = vi.hoisted(() => vi.fn(async () => Buffer.from("webp")));

const client = vi.hoisted(() => () => ({
  from: db.from,
  rpc: db.rpc,
  storage: {
    from: () => ({
      upload: storage.upload,
      remove: storage.remove,
      getPublicUrl: (path: string) => ({ data: { publicUrl: `https://fichiers.test/${path}` } }),
    }),
  },
}));

vi.mock("@/lib/supabase/admin", () => ({ createAdminSupabase: () => client() }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabase: async () => client() }));
vi.mock("@/lib/supabase/public", () => ({ createPublicSupabase: () => client() }));
vi.mock("@/lib/payments/saspay", () => ({ createCheckoutSession: session }));
vi.mock("@/lib/security/audit", () => ({ recordAudit: audit }));
vi.mock("@/lib/images/process", () => ({ processLogo: image }));
vi.mock("@/services/payments/settle", () => ({ recheckSubscription: recheck }));
vi.mock("@/services/plantations/reference-lists", () => ({
  listCountryOptions: async () => ({ countries: [{ code: "SN", name: "Sénégal" }, { code: "AQ", name: "Antarctique" }] }),
}));
vi.mock("next/cache", () => ({ revalidateTag: revalidate, unstable_cache: <T,>(read: T) => read }));

const { createShop, updateShop, closeShop } = await import("@/services/shops/manage");
const { listMyShops, readMyShop, listShopPayments, openingConditions, getPublicShop } = await import("@/services/shops/read");
const { shopCountries, newShopValues, editShopValues } = await import("@/services/shops/form");
const { startSubscription, subscriptionsOpen } = await import("@/services/subscriptions/checkout");
const { subscriptionPaymentState } = await import("@/services/subscriptions/status");
const { reminderEmail, sendRenewalReminders, runSubscriptionTasks } = await import("@/services/subscriptions/tasks");
const { subscriptionTarget } = await import("@/services/subscriptions/target");

const user = { id: "awa", email: "awa@example.test" } as CurrentUser;
const config: SaspayConfig = { apiUrl: "http://127.0.0.1:1/api/v1", secretKey: "k", webhookSecret: "s", mode: "local" };
const headers = new Headers();
const shopId = "9f1c6c9e-2b1a-4d55-8f4e-0a2b7c3d4e5f";
const input = {
  name: "Pépinière",
  address: "Marché",
  countryCode: "SN",
  city: "Diannah",
  dialCode: "+221",
  phone: "77 123 45 67",
  description: "Plants",
};
const row = {
  id: shopId,
  name: "Pépinière",
  address: "Marché",
  country_code: "SN",
  city: "Diannah",
  phone: "+221771234567",
  description: "Plants",
  logo_path: "awa/logo.webp",
  status: "active",
  suspension_reason: null,
  coverage: [{ expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString() }],
};
const broken = { error: { code: "XX000", message: "panne" } };

beforeEach(() => {
  vi.clearAllMocks();
  db.reset();
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.plantelemonde.com");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "cle-de-test");
  vi.stubEnv("IP_HASH_SALT", "sel-de-test-unitaire");
  // La CI pose des valeurs repères pour SasPay : sans ceci, les paiements y seraient « ouverts ».
  vi.stubEnv("SASPAY_SECRET_KEY", "");
  vi.stubEnv("SASPAY_WEBHOOK_SECRET", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  storage.upload.mockResolvedValue({ error: null });
  storage.remove.mockResolvedValue({ error: null });
  session.mockResolvedValue({ sessionId: "session-1", checkoutUrl: "https://pay.saspay.me/x" });
});

describe("créer une boutique", () => {
  const allowed = () => db.answer("rpc:can_open_shop", { data: true });

  it("enregistre le numéro au format international, au nom de la personne", async () => {
    allowed();
    db.answer("shops", { data: { id: shopId } });

    await expect(createShop(user, input, null, headers)).resolves.toEqual({ id: shopId });

    expect(db.args("shops", "insert")[0]![0]).toMatchObject({ owner_id: "awa", phone: "+221771234567", country_code: "SN" });
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "shop.created", entityId: shopId }));
  });

  it("refuse sans arbre approuvé, et n'écrit rien", async () => {
    db.answer("rpc:can_open_shop", { data: false });

    await expect(createShop(user, input, null, headers)).rejects.toMatchObject({ code: "TREE_REQUIRED" });
    expect(db.args("shops", "insert")).toEqual([]);
  });

  it("refuse un numéro qui n'existe pas", async () => {
    await expect(createShop(user, { ...input, phone: "1234" }, null, headers)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      fields: ["body.phone"],
    });
    expect(db.calls).toEqual([]);
  });

  it.each([
    ["PLS01", "SHOP_LIMIT"],
    ["PLS02", "SHOP_LOCALITY_TAKEN"],
  ])("traduit le refus %s de la base", async (code, expected) => {
    allowed();
    db.answer("shops", { error: { code, message: "refus" } });

    await expect(createShop(user, input, null, headers)).rejects.toMatchObject({ code: expected });
  });

  it("dépose le logo, puis l'ancien s'efface", async () => {
    allowed();
    db.answer("shops", { data: { id: shopId } }, { data: { logo_path: "awa/ancien.webp" } }, {});

    await createShop(user, input, new Uint8Array([1]), headers);

    const [path] = storage.upload.mock.calls[0]!;
    expect(path).toMatch(new RegExp(`^awa/${shopId}-[0-9a-f-]{36}\\.webp$`));
    expect(storage.remove).toHaveBeenCalledWith(["awa/ancien.webp"]);
  });

  it("retire le fichier déposé quand la fiche ne peut pas être écrite", async () => {
    allowed();
    db.answer("shops", { data: { id: shopId } }, { data: null }, broken);

    await expect(createShop(user, input, new Uint8Array([1]), headers)).rejects.toBeInstanceOf(AppError);
    expect(storage.remove).toHaveBeenCalledWith([storage.upload.mock.calls[0]![0]]);
  });

  it("signale un stockage indisponible, et note un fichier resté là sans échouer", async () => {
    allowed();
    db.answer("shops", { data: { id: shopId } });
    storage.upload.mockResolvedValueOnce({ error: { message: "plein" } });
    await expect(createShop(user, input, new Uint8Array([1]), headers)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    // La boutique n'est pas laissée à moitié créée : un second essai doit rester possible.
    expect(db.args("shops", "delete")).toHaveLength(1);
    expect(audit).not.toHaveBeenCalled();

    allowed();
    db.answer("shops", { data: { id: shopId } }, { data: { logo_path: "awa/ancien.webp" } }, {});
    storage.remove.mockResolvedValueOnce({ error: { message: "absent" } });
    await expect(createShop(user, input, new Uint8Array([1]), headers)).resolves.toEqual({ id: shopId });
  });
});

describe("corriger et fermer", () => {
  it("corrige la boutique de la personne et rafraîchit le public", async () => {
    db.answer("shops", { data: [{ id: shopId }] });

    await updateShop(user, shopId, input, null, headers);

    expect(db.args("shops", "eq")).toContainEqual(["owner_id", "awa"]);
    expect(revalidate).toHaveBeenCalledWith("shops", { expire: 0 });
  });

  it("répond « introuvable » pour la boutique d'une autre personne", async () => {
    db.answer("shops", { data: [] });

    await expect(updateShop(user, shopId, input, new Uint8Array([1]), headers)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it("ferme ce qui est à la personne et n'est pas suspendu par la modération", async () => {
    db.answer("shops", { data: [{ id: shopId }] });

    await closeShop(user, shopId, headers);

    expect(db.args("shops", "or")[0]).toEqual(["suspension_reason.is.null,suspension_reason.neq.moderation"]);
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "shop.closed" }));
  });

  it("ne ferme rien d'autre", async () => {
    db.answer("shops", { data: [] });

    await expect(closeShop(user, shopId, headers)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(audit).not.toHaveBeenCalled();
  });
});

describe("lire", () => {
  it("rend ses boutiques, les fermées en dernier, avec leur état", async () => {
    db.answer("shops", {
      data: [
        { ...row, id: "fermee", status: "closed", coverage: [], logo_path: null },
        row,
      ],
    });

    const shops = await listMyShops("awa");

    expect(shops.map((shop) => [shop.id, shop.state])).toEqual([[shopId, "active"], ["fermee", "closed"]]);
    expect(shops[0]!.logo).toBe("https://fichiers.test/awa/logo.webp");
    expect(shops[1]).toMatchObject({ logo: null, paidUntil: null });
  });

  it("rend une boutique, ou rien", async () => {
    db.answer("shops", { data: row }, { data: null });

    await expect(readMyShop("awa", shopId)).resolves.toMatchObject({ id: shopId, countryCode: "SN" });
    await expect(readMyShop("awa", shopId)).resolves.toBeNull();
  });

  it("pagine les paiements, et sait s'il en reste", async () => {
    const payment = {
      id: "p",
      created_at: "2026-12-01T00:00:00Z",
      amount_minor: 328_000,
      currency: "XOF",
      status: "active",
      period_start: null,
      expires_at: null,
    };
    db.answer("shop_subscriptions", { data: Array.from({ length: 11 }, (_, index) => ({ ...payment, id: `p${index}` })) });

    const history = await listShopPayments(shopId, 2);

    expect(history.hasMore).toBe(true);
    expect(history.payments).toHaveLength(10);
    expect(db.args("shop_subscriptions", "range")[0]).toEqual([10, 20]);
  });

  it("dit si les conditions d'ouverture sont réunies", async () => {
    db.answer("rpc:can_open_shop", { data: true });
    db.answer("shops", { data: null, error: null });

    await expect(openingConditions("awa")).resolves.toEqual({ approvedTree: true, openShops: 0, maximum: 5 });
  });

  it("rend la boutique publique, ou rien", async () => {
    db.answer("public_shops", { data: { ...row, logo_path: null } }, { data: null }, { data: { ...row, phone: null } });

    await expect(getPublicShop(shopId)).resolves.toMatchObject({ phone: "+221771234567", logo: null });
    await expect(getPublicShop(shopId)).resolves.toBeNull();
    await expect(getPublicShop(shopId)).rejects.toBeInstanceOf(AppError);
  });

  it.each([
    ["listMyShops", "shops", () => listMyShops("awa")],
    ["readMyShop", "shops", () => readMyShop("awa", shopId)],
    ["listShopPayments", "shop_subscriptions", () => listShopPayments(shopId, 1)],
    ["openingConditions", "rpc:can_open_shop", () => openingConditions("awa")],
    ["getPublicShop", "public_shops", () => getPublicShop(shopId)],
  ])("%s signale une panne de la base", async (_name, table, read) => {
    db.answer(table, broken);
    await expect(read()).rejects.toBeInstanceOf(AppError);
  });
});

describe("le formulaire", () => {
  it("propose les pays avec leur indicatif", async () => {
    await expect(shopCountries("fr")).resolves.toEqual([
      { code: "SN", name: "Sénégal", dialCode: "+221" },
      { code: "AQ", name: "Antarctique", dialCode: null },
    ]);
  });

  it("part du pays du profil, ou du Sénégal pour l'indicatif", async () => {
    db.answer("profiles", { data: { country_code: "FR", city: "Lyon" } }, { data: null });

    await expect(newShopValues("awa")).resolves.toMatchObject({ countryCode: "FR", city: "Lyon", dialCode: "+33" });
    await expect(newShopValues("awa")).resolves.toMatchObject({ countryCode: "", city: "", dialCode: "+221" });
  });

  it("sépare le numéro enregistré pour le corriger", () => {
    const shop = { ...row, countryCode: "SN", logo: null, paidUntil: null, state: "draft" as const };

    expect(editShopValues(shop)).toMatchObject({ dialCode: "+221", phone: "771234567" });
    expect(editShopValues({ ...shop, phone: null })).toMatchObject({ dialCode: "+221", phone: "" });
  });
});

describe("ouvrir un paiement", () => {
  const ready = (changes: Record<string, unknown> = {}) => {
    db.answer("shops", { data: { country_code: "SN", status: "draft", suspension_reason: null, ...changes } });
    db.answer("rpc:can_open_shop", { data: true });
    db.answer("profiles", { data: { first_name: "Awa", last_name: "Diatta" } });
    db.answer("shop_subscriptions", { data: { id: "abo-1" } });
  };

  it("fixe le montant côté serveur et garde la référence à retrouver", async () => {
    ready();

    await expect(startSubscription(user, shopId, "fr", headers, config)).resolves.toEqual({
      checkoutUrl: "https://pay.saspay.me/x",
    });

    const [[subscription]] = db.args("shop_subscriptions", "insert") as [[Record<string, unknown>]];
    expect(subscription).toMatchObject({ shop_id: shopId, amount_minor: 328_000, currency: "XOF" });
    const request = session.mock.calls[0]![1] as { returnUrl: string; description: string; country?: string };
    expect(request.returnUrl).toBe(
      `https://www.plantelemonde.com/fr/dashboard/boutiques/${shopId}?paiement=${subscription.tx_ref as string}`,
    );
    expect(request.description).toContain(subscription.tx_ref as string);
    expect(request.country).toBe("SN");
    expect(db.args("payment_transactions", "insert")[0]![0]).toMatchObject({
      kind: "subscription",
      subscription_id: "abo-1",
      provider_session_id: "session-1",
    });
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ action: "subscription.created" }));
  });

  it("annule l'abonnement quand SasPay ne répond pas", async () => {
    ready();
    session.mockRejectedValueOnce(new AppError("SERVICE_UNAVAILABLE"));

    await expect(startSubscription(user, shopId, "en", headers, config)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(db.args("shop_subscriptions", "update")[0]![0]).toEqual({ status: "cancelled" });
    expect(db.args("payment_transactions", "insert")).toEqual([]);
  });

  it("refuse tant que les paiements sont fermés, et sans adresse e-mail", async () => {
    await expect(startSubscription(user, shopId, "fr", headers, null)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    await expect(startSubscription({ ...user, email: "" }, shopId, "fr", headers, config)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(db.calls).toEqual([]);
    expect(subscriptionsOpen()).toBe(false);
  });

  it.each([
    ["inconnue", null, "NOT_FOUND"],
    ["fermée", { status: "closed" }, "FORBIDDEN"],
    ["suspendue par la modération", { status: "suspended", suspension_reason: "moderation" }, "FORBIDDEN"],
  ])("refuse une boutique %s", async (_name, changes, code) => {
    db.answer("shops", { data: changes && { country_code: "SN", suspension_reason: null, ...changes } });

    await expect(startSubscription(user, shopId, "fr", headers, config)).rejects.toMatchObject({ code });
    expect(session).not.toHaveBeenCalled();
  });

  it("refuse un vendeur qui n'a plus d'arbre approuvé", async () => {
    db.answer("shops", { data: { country_code: "FR", status: "active", suspension_reason: null } });
    db.answer("rpc:can_open_shop", { data: false });

    await expect(startSubscription(user, shopId, "fr", headers, config)).rejects.toMatchObject({ code: "TREE_REQUIRED" });
  });
});

describe("suivre un paiement", () => {
  const found = (status: string) => db.answer("shop_subscriptions", { data: { id: "abo-1", status, expires_at: null } });
  const state = () => subscriptionPaymentState("awa", shopId, "SUB-AAAAAAAAAAAAAAAA", headers);

  it("interroge SasPay tant qu'il est en attente, puis relit la base", async () => {
    found("pending");
    found("active");

    await expect(state()).resolves.toEqual({ status: "active", expiresAt: null });
    expect(recheck).toHaveBeenCalledWith("abo-1", "SUB-AAAAAAAAAAAAAAAA", headers);
  });

  it("reste en attente quand SasPay est injoignable", async () => {
    found("pending");
    recheck.mockRejectedValueOnce(new Error("injoignable"));

    await expect(state()).resolves.toMatchObject({ status: "pending" });
  });

  it.each([
    ["anomaly", "review"],
    ["failed", "cancelled"],
  ])("un abonnement annulé avec un paiement « %s » donne « %s »", async (payment, expected) => {
    found("cancelled");
    db.answer("payment_transactions", { data: { status: payment } });

    await expect(state()).resolves.toMatchObject({ status: expected });
  });

  it("répond « introuvable » pour le paiement d'une autre personne", async () => {
    db.answer("shop_subscriptions", { data: null });

    await expect(state()).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(recheck).not.toHaveBeenCalled();
  });
});

describe("la tâche du jour", () => {
  const reminder = {
    subscription_id: "abo-1",
    shop_id: shopId,
    shop_name: "Pépinière",
    email: "awa@example.test",
    locale: "fr",
    expires_at: "2027-01-05T10:00:00Z",
    kind: "week",
  };

  it("écrit dans la langue de la personne, avec le lien de la boutique", () => {
    const french = reminderEmail(reminder);
    const english = reminderEmail({ ...reminder, locale: "en" });

    expect(french.text).toContain("rien n’est prélevé automatiquement");
    expect(french.text).toContain(`/fr/dashboard/boutiques/${shopId}`);
    expect(english.subject).toContain("subscription to renew");
    expect(english.text).toContain(`/en/dashboard/shops/${shopId}`);
    expect(reminderEmail({ ...reminder, locale: "ar" }).subject).toBe(french.subject);
  });

  it("réserve chaque rappel avant de l'envoyer", async () => {
    const send = vi.fn();
    db.answer("rpc:due_subscription_reminders", { data: [reminder, { ...reminder, subscription_id: "abo-2", kind: "day" }] });
    db.answer("shop_subscriptions", { data: [{ id: "abo-1" }] }, { data: [] });

    await expect(sendRenewalReminders({ send })).resolves.toEqual({ sent: 1, failed: 0 });

    expect(send).toHaveBeenCalledOnce();
    expect(Object.keys(db.args("shop_subscriptions", "update")[0]![0] as object)).toEqual(["reminded_week_at"]);
    expect(Object.keys(db.args("shop_subscriptions", "update")[1]![0] as object)).toEqual(["reminded_day_at"]);
  });

  it.each(["week", "day"])("rend la réservation quand l'envoi « %s » échoue", async (kind) => {
    db.answer("rpc:due_subscription_reminders", { data: [{ ...reminder, kind }] });
    db.answer("shop_subscriptions", { data: [{ id: "abo-1" }] });

    await expect(sendRenewalReminders({ send: vi.fn().mockRejectedValue(new Error("panne")) })).resolves.toEqual({
      sent: 0,
      failed: 1,
    });
    expect(db.args("shop_subscriptions", "update")[1]![0]).toEqual({ [`reminded_${kind}_at`]: null });
  });

  it("n'envoie rien sans service d'e-mail", async () => {
    await expect(sendRenewalReminders(null)).resolves.toEqual({ sent: 0, failed: 0 });
    expect(db.calls).toEqual([]);
  });

  it("met les statuts à jour et rafraîchit le public s'il le faut", async () => {
    db.answer("rpc:expire_subscriptions", { data: 2 }, { data: 0 });
    db.answer("rpc:due_subscription_reminders", { data: [] }, { data: [] });

    await expect(runSubscriptionTasks({ send: vi.fn() })).resolves.toEqual({ suspended: 2, sent: 0, failed: 0 });
    await runSubscriptionTasks({ send: vi.fn() });

    expect(revalidate).toHaveBeenCalledOnce();
  });

  it("signale une panne de la base", async () => {
    db.answer("rpc:expire_subscriptions", broken);
    await expect(runSubscriptionTasks(null)).rejects.toBeInstanceOf(AppError);
  });
});

describe("ce qu'un abonnement a de propre", () => {
  it("se retrouve par sa référence", async () => {
    db.answer("shop_subscriptions", { data: { id: "abo-1", amount_minor: 328_000, currency: "XOF" } }, { data: null }, broken);

    await expect(subscriptionTarget.load("SUB-A")).resolves.toEqual({ id: "abo-1", amountMinor: 328_000, currency: "XOF" });
    await expect(subscriptionTarget.load("SUB-B")).resolves.toBeNull();
    await expect(subscriptionTarget.load("SUB-C")).rejects.toBeInstanceOf(AppError);
  });

  it("rafraîchit le public après un paiement réussi, et seulement là", async () => {
    await subscriptionTarget.followUp("abo-1", "failed", false);
    expect(revalidate).not.toHaveBeenCalled();
    await subscriptionTarget.followUp("abo-1", "succeeded", true);
    expect(revalidate).toHaveBeenCalledOnce();
  });

  it("n'abandonne que ce qui attend encore", async () => {
    db.answer("shop_subscriptions", {}, broken);

    await subscriptionTarget.abandon("abo-1");
    expect(db.args("shop_subscriptions", "eq")).toContainEqual(["status", "pending"]);
    await expect(subscriptionTarget.abandon("abo-1")).rejects.toBeInstanceOf(AppError);
  });
});
