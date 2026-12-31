// @vitest-environment node
// Les services de l'administration sans base ni réseau : ce qui est demandé à la base, ce qui est
// refusé avant d'y toucher, et ce qui est inscrit au journal. Les règles de la base et les portes
// (route, action, page) sont dans tests/integration/.
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CurrentUser } from "@/lib/auth/current-user";
import { AppError } from "@/lib/security/errors";

const db = await vi.hoisted(async () => (await import("../payments/fake-db")).createFakeDb());
const storage = vi.hoisted(() => ({ upload: vi.fn(), remove: vi.fn() }));
const audit = vi.hoisted(() => vi.fn());
const revalidate = vi.hoisted(() => vi.fn());
const image = vi.hoisted(() => vi.fn(async () => Buffer.from("webp")));
const auth = vi.hoisted(() => ({ signInWithPassword: vi.fn(), signOut: vi.fn(async () => ({ error: null as unknown })) }));
const claims = vi.hoisted(() => vi.fn());
const emailLimit = vi.hoisted(() => vi.fn());

const client = vi.hoisted(() => () => ({
  from: db.from,
  rpc: db.rpc,
  auth: { getClaims: claims },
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
vi.mock("@/lib/security/audit", () => ({ recordAudit: audit }));
vi.mock("@/lib/images/process", () => ({ processLogo: image }));
vi.mock("@/services/auth/clients", () => ({
  privilegedAuth: () => auth,
  authFailure: () => new AppError("SERVICE_UNAVAILABLE"),
}));
vi.mock("@/services/auth/limits", () => ({ enforceEmailLimit: emailLimit }));
vi.mock("@/services/plantations/names", () => ({
  namesFor: async () => ({
    trees: new Map([[1, { name: "Manguier", isOther: false }]]),
    countries: new Map([["SN", { name: "Sénégal", continent: "AF" }]]),
    continents: new Map(),
  }),
}));
vi.mock("next/cache", () => ({ revalidateTag: revalidate, unstable_cache: <T,>(read: T) => read }));

const comments = await import("@/services/admin/comments");
const content = await import("@/services/admin/content");
const exporting = await import("@/services/admin/exports");
const finances = await import("@/services/admin/finances");
const gallery = await import("@/services/admin/gallery");
const journal = await import("@/services/admin/journal");
const partners = await import("@/services/admin/partners");
const reauth = await import("@/services/admin/reauth");
const settings = await import("@/services/admin/settings");
const shops = await import("@/services/admin/shops");
const publicSettings = await import("@/services/settings/read");
const publicContent = await import("@/services/content/read");

const member = (roles: string[], status = "active") => ({ id: "awa", email: "awa@example.test", roles, status }) as CurrentUser;
const admin = member(["admin"]);
const moderator = member(["moderator"]);
const planter = member(["planter"]);
const headers = new Headers();
const id = "9f1c6c9e-2b1a-4d55-8f4e-0a2b7c3d4e5f";
const day = "2026-12-24T10:00:00+00:00";

beforeEach(() => {
  db.reset();
  vi.clearAllMocks();
  storage.upload.mockResolvedValue({ error: null });
  storage.remove.mockResolvedValue({ error: null });
  claims.mockResolvedValue({ data: { claims: { session_id: "s-1" } }, error: null });
  publicSettings.forgetSettings();
});

/** Ce qui a été inscrit au journal : le nom de l'action et l'objet visé. */
const logged = () => audit.mock.calls.map(([entry]) => [entry.action, entry.entityId]);

describe("le rôle, revérifié par chaque service", () => {
  it.each([
    ["les finances", () => finances.listFinances(moderator, { vue: "sponsoring" })],
    ["un remboursement", () => finances.recordRefund(moderator, { transactionId: id, amount: "1", currency: "XOF", reference: "r", reason: "m" }, headers)],
    ["un export", () => exporting.exportCsv(moderator, "donations", {}, headers)],
    ["le journal", () => journal.listJournal(moderator, {})],
    ["les réglages", () => settings.getSettingsForAdmin(moderator)],
    ["un réglage", () => settings.saveSetting(moderator, { key: "shops.open", value: false }, headers)],
    ["les partenaires", () => partners.listPartnersForAdmin(moderator)],
    ["un partenaire", () => partners.savePartnerLogo(moderator, id, new Uint8Array(), headers)],
    ["les articles", () => content.listArticlesForAdmin(moderator)],
    ["une catégorie", () => content.saveCategory(moderator, { id: 1, nameFr: "a", nameEn: "b", active: false }, headers)],
    ["la vérification d'un vendeur", () => shops.verifyShop(moderator, { id, verified: true }, headers)],
    ["la galerie", () => gallery.listGalleryPhotos(planter, { etat: "visible" }, "fr")],
    ["les commentaires", () => comments.listComments(planter, { etat: "visible" })],
    ["les boutiques", () => shops.listShops(planter, {}, "fr")],
    ["les produits", () => shops.listProductsForReview(planter, { etat: "published" })],
  ])("refuse %s à qui n'en a pas le droit, sans toucher à la base", async (_name, attempt) => {
    await expect(attempt()).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(db.calls).toEqual([]);
  });

  it("refuse un administrateur suspendu", async () => {
    await expect(finances.listFinances(member(["admin"], "suspended"), { vue: "sponsoring" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("confirmation du mot de passe", () => {
  it("vérifie le mot de passe dans une session à part, puis note la confirmation de cette session", async () => {
    auth.signInWithPassword.mockResolvedValue({ data: { user: { id: "awa" } }, error: null });

    await reauth.confirmIdentity(admin, "secret-de-test", headers);

    expect(emailLimit).toHaveBeenCalledWith("confirmIdentity", "awa@example.test");
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(db.args("admin_confirmations", "upsert")[0]?.[0]).toMatchObject({ user_id: "awa", session_id: "s-1" });
    expect(logged()).toEqual([["admin.confirm_identity", "awa"]]);
  });

  it("refuse un mauvais mot de passe sans rien noter", async () => {
    auth.signInWithPassword.mockResolvedValue({ data: {}, error: { code: "invalid_credentials" } });

    await expect(reauth.confirmIdentity(admin, "faux", headers)).rejects.toMatchObject({ code: "INVALID_CREDENTIALS" });
    expect(db.calls).toEqual([]);
    expect(audit).not.toHaveBeenCalled();
  });

  it("ne confond pas une panne avec un mauvais mot de passe", async () => {
    auth.signInWithPassword.mockResolvedValue({ data: {}, error: { code: "autre" } });

    await expect(reauth.confirmIdentity(admin, "x", headers)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("refuse une session d'un autre compte, et un compte sans adresse", async () => {
    auth.signInWithPassword.mockResolvedValue({ data: { user: { id: "autre" } }, error: null });
    auth.signOut.mockResolvedValueOnce({ error: { message: "coupure" } });

    await expect(reauth.confirmIdentity(admin, "x", headers)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(reauth.confirmIdentity({ ...admin, email: undefined } as unknown as CurrentUser, "x", headers)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("exige une confirmation récente de la session en cours", async () => {
    db.answer("admin_confirmations", { data: [] }, { data: [{ confirmed_at: day }] });

    await expect(reauth.assertRecentAuth(admin)).rejects.toMatchObject({ code: "REAUTH_REQUIRED" });
    await expect(reauth.assertRecentAuth(admin)).resolves.toBeUndefined();
    expect(db.args("admin_confirmations", "eq")).toContainEqual(["session_id", "s-1"]);
  });

  it("refuse une session illisible", async () => {
    claims.mockResolvedValue({ data: null, error: null });

    await expect(reauth.assertRecentAuth(admin)).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  });
});

describe("finances", () => {
  const rows = {
    sponsoring: {
      table: "donations",
      row: { id, donor_name: "Awa", donor_email: "a@b.test", amount_minor: 500_000, currency: "XOF", status: "succeeded", tx_ref: "DON-1", created_at: day, receipts: [{ number: 7, issued_at: day }] },
      expected: { label: "Awa", refundable: false, details: ["a@b.test", "DON-1", "PLM-2026-000007"] },
    },
    abonnements: {
      table: "shop_subscriptions",
      row: { id, amount_minor: 328_000, currency: "XOF", status: "active", tx_ref: "SUB-1", expires_at: day, created_at: day, shops: { name: "Pépinière" } },
      expected: { label: "Pépinière", details: ["SUB-1", "2026-12-24"] },
    },
    paiements: {
      table: "payment_transactions",
      row: { id, kind: "donation", tx_ref: "DON-1", provider_transaction_id: "t", method: "wave", expected_amount_minor: 100, confirmed_amount_minor: 90, currency: "XOF", status: "succeeded", created_at: day, donations: { currency: "EUR" } },
      // Un don converti porte la devise réellement reçue.
      expected: { amountMinor: 90, currency: "EUR", refundable: true },
    },
    anomalies: {
      table: "payment_transactions",
      row: { id, kind: "subscription", tx_ref: "SUB-2", provider_transaction_id: null, method: null, expected_amount_minor: 100, confirmed_amount_minor: null, currency: "XOF", status: "anomaly", created_at: day, donations: null },
      expected: { amountMinor: 100, currency: "XOF", refundable: false, details: ["subscription"] },
    },
    remboursements: {
      table: "refunds",
      row: { id, amount_minor: 100, currency: "XOF", provider_reference: "R-1", reason: "doublon", created_at: day, payment_transactions: { tx_ref: "DON-1", kind: "donation" } },
      expected: { label: "DON-1", status: "refunded", details: ["R-1", "doublon"] },
    },
  } as const;

  it.each(Object.entries(rows))("lit la vue « %s » avec la session de la personne", async (vue, sample) => {
    db.answer(sample.table, { data: [sample.row] });

    const page = await finances.listFinances(admin, { vue: vue as keyof typeof rows, suite: "illisible" });

    expect(page.nextCursor).toBeNull();
    expect(page.items[0]).toMatchObject(sample.expected);
    expect(db.args(sample.table, "limit")[0]).toEqual([21]);
  });

  it("dit la suite quand il y a plus qu'une page", async () => {
    db.answer("donations", { data: Array.from({ length: 21 }, () => ({ ...rows.sponsoring.row, receipts: null })) });

    const page = await finances.listFinances(admin, { vue: "sponsoring" });

    expect(page.items).toHaveLength(20);
    expect(page.nextCursor).toEqual(expect.any(String));
    db.answer("donations", { data: [] });
    await finances.listFinances(admin, { vue: "sponsoring", suite: page.nextCursor! });
    expect(db.args("donations", "or")).toHaveLength(1);
  });

  it("remonte un refus de la base", async () => {
    db.answer("refunds", { error: { code: "42501", message: "refusé" } });

    await expect(finances.listFinances(admin, { vue: "remboursements" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("note un remboursement en unités mineures, et l'inscrit au journal", async () => {
    db.answer("rpc:record_refund", { data: "r-1" });

    await finances.recordRefund(admin, { transactionId: id, amount: "1 000,50", currency: "XOF", reference: "R", reason: "doublon" }, headers);

    expect(db.calls[0]?.args[0]).toMatchObject({ p_actor_id: "awa", p_amount_minor: 100_050, p_currency: "XOF" });
    expect(logged()).toEqual([["refund.record", id]]);
  });

  it.each(["0", "abc", "1,234"])("refuse le montant « %s » sans toucher à la base", async (amount) => {
    await expect(
      finances.recordRefund(admin, { transactionId: id, amount, currency: "XOF", reference: "R", reason: "m" }, headers),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", fields: ["amount"] });
    expect(db.calls).toEqual([]);
  });

  it("n'inscrit rien quand la base refuse le remboursement", async () => {
    db.answer("rpc:record_refund", { error: { code: "23514", message: "trop grand" } });

    await expect(
      finances.recordRefund(admin, { transactionId: id, amount: "1", currency: "XOF", reference: "R", reason: "m" }, headers),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect(audit).not.toHaveBeenCalled();
  });
});

describe("exports", () => {
  it.each([
    ["plantations", "plantations", { id, status: "approved", tree_type_id: 1, other_tree_label: null, country_code: "SN", city: "Diannah", planted_on: "2026-12-01", declared_at: day }, "Diannah"],
    ["donations", "donations", { tx_ref: "DON-1", donor_name: "=CMD()", donor_email: "a@b.test", amount_minor: 150, currency: "XOF", status: "succeeded", created_at: day, confirmed_at: null }, "1.50"],
    ["subscriptions", "shop_subscriptions", { tx_ref: "SUB-1", amount_minor: 100, currency: "XOF", status: "active", period_start: day, expires_at: day, created_at: day, shops: { name: "Pépinière" } }, "Pépinière"],
    ["transactions", "payment_transactions", { tx_ref: "DON-1", kind: "donation", provider_transaction_id: "t", method: "wave", expected_amount_minor: 200, confirmed_amount_minor: null, currency: "XOF", status: "pending", created_at: day }, "2.00"],
  ] as const)("écrit le fichier « %s », borné à mille lignes et inscrit au journal", async (kind, table, row, expected) => {
    db.answer(table, { data: [row] });

    const file = await exporting.exportCsv(admin, kind, { from: "2026-12-01", to: "2026-12-31" }, headers);

    expect(file.rows).toBe(1);
    expect(file.filename).toMatch(new RegExp(`^plantelemonde-${kind === "donations" ? "sponsorings" : kind}-\\d{4}-\\d{2}-\\d{2}\\.csv$`));
    expect(file.csv).toContain(expected);
    // Une cellule qui commencerait par « = » serait lue comme une formule.
    expect(file.csv).not.toMatch(/(^|;)=CMD/m);
    expect(db.args(table, "limit")[0]).toEqual([1000]);
    expect(db.args(table, "lt")[0]?.[1]).toBe("2027-01-01T00:00:00.000Z");
    expect(logged()).toEqual([[`export.${kind}`, kind]]);
  });

  it("ne donne ni la position exacte d'un arbre ni son planteur", async () => {
    db.answer("plantations", { data: [] });
    await exporting.exportCsv(admin, "plantations", {}, headers);

    expect(String(db.args("plantations", "select")[0]?.[0])).not.toMatch(/latitude|longitude|location|user_id/);
  });

  it("n'inscrit rien quand la lecture échoue", async () => {
    for (const [kind, table] of [["plantations", "plantations"], ["donations", "donations"], ["subscriptions", "shop_subscriptions"], ["transactions", "payment_transactions"]] as const) {
      db.answer(table, { error: { code: "57014", message: "délai" } });
      await expect(exporting.exportCsv(admin, kind, {}, headers)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    }
    expect(audit).not.toHaveBeenCalled();
  });
});

describe("journal", () => {
  const entry = { id: 5, actor_id: "awa", action: "role.grant", entity: "user", entity_id: id, metadata: { requestId: "x", role: "moderator", count: 2 }, created_at: day };

  it("filtre par action, personne et période, et nomme qui a agi", async () => {
    db.answer("rpc:user_id_by_email", { data: "awa" });
    db.answer("audit_logs", { data: [entry, { ...entry, id: 4, action: "ancienne.action", actor_id: null, metadata: null }] });
    db.answer("profiles", { data: [{ id: "awa", first_name: "Awa", last_name: "Diallo" }] });

    const page = await journal.listJournal(admin, { action: "role.grant", acteur: "a@b.test", depuis: "2026-12-01", jusqua: "2026-12-31", suite: "9" });

    expect(page.items[0]).toMatchObject({ actor: "Awa Diallo", category: "account", details: [["role", "moderator"], ["count", "2"]] });
    expect(page.items[1]).toMatchObject({ action: null, category: null, actor: null, details: [] });
    expect(db.args("audit_logs", "lt")).toContainEqual(["id", 9]);
  });

  it("ne rend rien pour une personne inconnue", async () => {
    db.answer("rpc:user_id_by_email", { data: null });

    await expect(journal.listJournal(admin, { acteur: "x@y.test" })).resolves.toEqual({ items: [], nextCursor: null });
    await expect(journal.listJournal(admin, { acteur: "sans arobase" })).resolves.toEqual({ items: [], nextCursor: null });
  });

  it("accepte un identifiant, et dit la suite", async () => {
    db.answer("audit_logs", { data: Array.from({ length: 21 }, (_, index) => ({ ...entry, id: 100 - index, actor_id: null })) });

    const page = await journal.listJournal(admin, { acteur: id });

    expect(page.nextCursor).toBe("81");
    expect(db.args("audit_logs", "eq")).toContainEqual(["actor_id", id]);
  });
});

describe("réglages", () => {
  it("lit les valeurs enregistrées par-dessus celles par défaut, et les garde un instant", async () => {
    db.answer("app_settings", { data: [{ key: "shops.open", value: false }, { key: "inconnue", value: true }] });

    await expect(publicSettings.readSettings()).resolves.toMatchObject({ "shops.open": false, "donations.open": true, "plantations.daily_limit": 50 });
    await expect(publicSettings.assertOpen("shops.open")).rejects.toMatchObject({ code: "FEATURE_CLOSED" });
    await expect(publicSettings.assertOpen("donations.open")).resolves.toBeUndefined();
    expect(db.args("app_settings", "select")).toHaveLength(1);
  });

  it("laisse le site ouvert quand la base est illisible", async () => {
    db.answer("app_settings", { error: { message: "coupure" } });

    await expect(publicSettings.readSettings()).resolves.toMatchObject({ "donations.open": true });
  });

  it("enregistre un réglage, l'inscrit au journal et le relit aussitôt", async () => {
    await settings.saveSetting(admin, { key: "plantations.daily_limit", value: 5 }, headers);

    expect(db.args("app_settings", "upsert")[0]?.[0]).toMatchObject({ key: "plantations.daily_limit", value: 5, updated_by: "awa" });
    expect(logged()).toEqual([["setting.update", "plantations.daily_limit"]]);
    db.answer("app_settings", { data: [{ key: "plantations.daily_limit", value: 5 }] });
    await expect(settings.getSettingsForAdmin(admin)).resolves.toMatchObject({ "plantations.daily_limit": 5 });
  });

  it("n'inscrit rien quand l'écriture est refusée", async () => {
    db.answer("app_settings", { error: { code: "23514", message: "clé interdite" } });

    await expect(settings.saveSetting(admin, { key: "shops.open", value: true }, headers)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect(audit).not.toHaveBeenCalled();
  });
});

describe("partenaires", () => {
  const input = { name: "Ecole", descriptionFr: "Ici", descriptionEn: "", category: "school" as const, website: "", position: 1, active: true };

  it("liste les partenaires avec leur logo", async () => {
    db.answer("partners", {
      data: [
        { id, name: "Ecole", descriptions: { fr: "Ici", en: "Here" }, category: "school", logo_path: "l.webp", website: "https://ecole.test", position: 1, active: true },
        { id, name: "ONG", descriptions: {}, category: "ngo", logo_path: null, website: null, position: 2, active: false },
      ],
    });

    const [first, second] = await partners.listPartnersForAdmin(admin);

    expect(first).toMatchObject({ descriptionEn: "Here", logo: "https://fichiers.test/l.webp" });
    expect(second).toMatchObject({ descriptionFr: "", website: "", logo: null });
  });

  it("ajoute puis modifie un partenaire", async () => {
    db.answer("partners", { data: [{ id }] }, { data: [{ id }] });

    await partners.savePartner(admin, input, headers);
    await partners.savePartner(admin, { ...input, id, descriptionEn: "Here" }, headers);

    expect(db.args("partners", "insert")[0]?.[0]).toMatchObject({ descriptions: { fr: "Ici" }, website: null });
    expect(db.args("partners", "update")[0]?.[0]).toMatchObject({ descriptions: { fr: "Ici", en: "Here" } });
    expect(logged()).toEqual([["partner.create", id], ["partner.update", id]]);
  });

  it("ne modifie pas un partenaire disparu", async () => {
    db.answer("partners", { data: [] });

    await expect(partners.savePartner(admin, { ...input, id }, headers)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(audit).not.toHaveBeenCalled();
  });

  it("remplace le logo et efface l'ancien", async () => {
    db.answer("partners", { data: { logo_path: "ancien.webp" } }, { data: null });
    storage.remove.mockResolvedValue({ error: { message: "resté" } });

    await partners.savePartnerLogo(admin, id, new Uint8Array([1]), headers);

    expect(image).toHaveBeenCalled();
    expect(storage.remove).toHaveBeenCalledWith(["ancien.webp"]);
    expect(logged()).toEqual([["partner.logo", id]]);
  });

  it("refuse un logo sans partenaire, et ne garde pas un fichier que la base n'a pas noté", async () => {
    db.answer("partners", { data: null });
    await expect(partners.savePartnerLogo(admin, id, new Uint8Array([1]), headers)).rejects.toMatchObject({ code: "NOT_FOUND" });

    db.answer("partners", { data: { logo_path: null } });
    storage.upload.mockResolvedValueOnce({ error: { message: "plein" } });
    await expect(partners.savePartnerLogo(admin, id, new Uint8Array([1]), headers)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });

    db.answer("partners", { data: { logo_path: null } }, { error: { code: "23514", message: "non" } });
    await expect(partners.savePartnerLogo(admin, id, new Uint8Array([1]), headers)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect(storage.remove).toHaveBeenCalledOnce();
    expect(audit).not.toHaveBeenCalled();
  });
});

describe("contenus", () => {
  const article = {
    slug: "pluies",
    titleFr: "Les pluies",
    titleEn: "",
    summaryFr: "Résumé",
    summaryEn: "",
    bodyFr: "# Titre\n\nTexte <script>alert(1)</script>\n\n- un",
    bodyEn: "",
    status: "published" as const,
  };

  it("liste les articles et rend un article à modifier", async () => {
    db.answer("articles", { data: [{ id, slug: "pluies", titles: { fr: "Les pluies" }, status: "published", updated_at: day }] });
    await expect(content.listArticlesForAdmin(admin)).resolves.toMatchObject([{ title: "Les pluies", published: true }]);

    db.answer("articles", {
      data: { id, slug: "pluies", titles: { fr: "T", en: "T2" }, summaries: { fr: "R" }, bodies: { fr: [{ type: "paragraph", text: "Corps" }] }, status: "draft" },
    });
    await expect(content.getArticleForEdit(admin, id)).resolves.toMatchObject({ titleEn: "T2", summaryEn: "", bodyFr: "Corps", bodyEn: "" });

    db.answer("articles", { data: null });
    await expect(content.getArticleForEdit(admin, id)).resolves.toBeNull();
  });

  it("enregistre un article en blocs, sans HTML interprété, avec sa date de publication", async () => {
    db.answer("articles", { data: { id } });

    await content.saveArticle(admin, article, headers);

    const written = db.args("articles", "insert")[0]?.[0] as { bodies: unknown; published_at: string; author_id: string };
    expect(written.author_id).toBe("awa");
    expect(written.published_at).toEqual(expect.any(String));
    // Le texte reste du texte : des blocs, rendus et échappés par React.
    expect(written.bodies).toEqual({
      fr: [
        { type: "heading", text: "Titre" },
        { type: "paragraph", text: "Texte <script>alert(1)</script>" },
        { type: "list", items: ["un"] },
      ],
    });
    expect(logged()).toEqual([["article.create", id]]);
  });

  it("garde la date de première publication, et l'efface pour un brouillon", async () => {
    db.answer("articles", { data: { published_at: day } }, { data: null });
    await content.saveArticle(admin, { ...article, id }, headers);
    expect(db.args("articles", "update")[0]?.[0]).toMatchObject({ published_at: day });

    db.answer("articles", { data: { published_at: day } }, { data: null });
    await content.saveArticle(admin, { ...article, id, status: "draft", titleEn: "Rains", bodyEn: "Text" }, headers);
    expect(db.args("articles", "update")[1]?.[0]).toMatchObject({ published_at: null, titles: { fr: "Les pluies", en: "Rains" } });

    db.answer("articles", { data: null });
    await expect(content.saveArticle(admin, { ...article, id }, headers)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("supprime un article ou une fiche, avec le motif au journal", async () => {
    db.answer("articles", { data: [{ id }] });
    db.answer("team_members", { data: [{ id }] }, { data: [] });

    await content.deleteArticle(admin, { id, reason: "erreur" }, headers);
    await content.deleteTeamMember(admin, { id, reason: "départ" }, headers);
    await expect(content.deleteTeamMember(admin, { id, reason: "départ" }, headers)).rejects.toMatchObject({ code: "NOT_FOUND" });

    expect(logged()).toEqual([["article.delete", id], ["team.delete", id]]);
    expect(audit.mock.calls[0]?.[0].metadata).toEqual({ reason: "erreur" });
  });

  it("liste, ajoute et modifie les fiches de l'équipe", async () => {
    db.answer("team_members", { data: [{ id, name: "Awa", roles: { fr: "Référente" }, bios: null, position: 0, active: true }] });
    await expect(content.listTeamForAdmin(admin)).resolves.toMatchObject([{ roleFr: "Référente", bioFr: "" }]);

    const input = { name: "Awa", roleFr: "Référente", roleEn: "", bioFr: "", bioEn: "", position: 0, active: true };
    db.answer("team_members", { data: [{ id }] }, { data: [{ id }] }, { data: [] });
    await content.saveTeamMember(admin, input, headers);
    await content.saveTeamMember(admin, { ...input, id, bioFr: "Ici" }, headers);
    await expect(content.saveTeamMember(admin, { ...input, id }, headers)).rejects.toMatchObject({ code: "NOT_FOUND" });

    expect(db.args("team_members", "insert")[0]?.[0]).toMatchObject({ bios: null });
    expect(logged()).toEqual([["team.create", id], ["team.update", id]]);
  });

  it("écrit un passage de page, ou le retire quand le français est vide", async () => {
    db.answer("page_sections", { data: [{ key: "contact.hours", bodies: { fr: [{ type: "paragraph", text: "8 h" }] } }] });
    await expect(content.listPageSections(admin)).resolves.toEqual([
      { key: "about.history", bodyFr: "", bodyEn: "" },
      { key: "contact.hours", bodyFr: "8 h", bodyEn: "" },
    ]);

    await content.savePageSection(admin, { key: "contact.hours", bodyFr: "9 h", bodyEn: "9 am" }, headers);
    await content.savePageSection(admin, { key: "contact.hours", bodyFr: "", bodyEn: "" }, headers);

    expect(db.args("page_sections", "upsert")).toHaveLength(1);
    expect(db.args("page_sections", "delete")).toHaveLength(1);
    expect(logged()).toEqual([["page.update", "contact.hours"], ["page.update", "contact.hours"]]);
  });

  it("renomme ou ferme une catégorie, sans jamais en supprimer", async () => {
    db.answer("product_categories", { data: [{ id: 1, slug: "plants", names: { fr: "Plants", en: "Seedlings" }, active: true }] });
    await expect(content.listCategoriesForAdmin(admin)).resolves.toMatchObject([{ nameEn: "Seedlings" }]);

    db.answer("product_categories", { data: [{ id: 1 }] }, { data: [] });
    await content.saveCategory(admin, { id: 1, nameFr: "Plants", nameEn: "Seedlings", active: false }, headers);
    await expect(content.saveCategory(admin, { id: 9, nameFr: "x", nameEn: "y", active: true }, headers)).rejects.toMatchObject({ code: "NOT_FOUND" });

    expect(db.args("product_categories", "delete")).toEqual([]);
    expect(logged()).toEqual([["category.update", "1"]]);
  });
});

describe("galerie et commentaires", () => {
  it("liste les photos, visibles ou masquées", async () => {
    db.answer("plantations", {
      data: [
        { id, tree_type_id: 1, other_tree_label: null, country_code: "SN", city: "Diannah", declared_at: day, photo_hidden_at: null, photo: { thumbnail_path: "t.webp" } },
        { id, tree_type_id: 2, other_tree_label: null, country_code: "XX", city: null, declared_at: day, photo_hidden_at: day, photo: null },
      ],
    });

    const page = await gallery.listGalleryPhotos(moderator, { etat: "masquee", suite: "?" }, "fr");

    expect(page.items[0]).toMatchObject({ tree: "Manguier", country: "Sénégal", photoUrl: "https://fichiers.test/t.webp" });
    expect(page.items[1]).toMatchObject({ tree: "", country: "XX", hidden: true, photoUrl: null });
  });

  it("masque et remontre une photo, une seule décision à la fois", async () => {
    db.answer("plantations", { data: [{ id }] }, { data: [{ id }] }, { data: [] });

    await gallery.setPhotoVisibility(moderator, { id, hidden: true, reason: "floue" }, headers);
    await gallery.setPhotoVisibility(moderator, { id, hidden: false, reason: "erreur" }, headers);
    await expect(gallery.setPhotoVisibility(moderator, { id, hidden: true, reason: "floue" }, headers)).rejects.toMatchObject({ code: "CONFLICT" });

    expect(logged()).toEqual([["gallery.hide", id], ["gallery.show", id]]);
  });

  it("liste les commentaires et applique les décisions", async () => {
    db.answer("comments", { data: [{ id, plantation_id: id, content: "Bravo", status: "visible", created_at: day, author: { first_name: "Awa", last_name: null } }] });
    await expect(comments.listComments(moderator, { etat: "visible" })).resolves.toMatchObject({ items: [{ author: "Awa", text: "Bravo" }] });

    await comments.moderateComment(moderator, { id, action: "hide" }, headers);
    await comments.moderateComment(moderator, { id, action: "restore" }, headers);
    await comments.deleteCommentAsStaff(moderator, { id, reason: "insulte" }, headers);
    expect(logged()).toEqual([["comment.hide", id], ["comment.restore", id], ["comment.remove", id]]);

    db.answer("rpc:moderate_comment", { error: { code: "PL404", message: "absent" } });
    await expect(comments.moderateComment(moderator, { id, action: "hide" }, headers)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("boutiques et produits", () => {
  const shop = { id, name: "Pépinière", city: "Diannah", country_code: "SN", address: "Marché", phone: null, description: "d", status: "suspended", suspension_reason: "moderation", verified_at: day, created_at: day, owner: { first_name: "Awa", last_name: "Diallo" } };

  it("liste les boutiques sans aucune donnée d'argent", async () => {
    db.answer("shops", { data: [shop, { ...shop, owner: null, verified_at: null }] });

    const page = await shops.listShops(moderator, { etat: "suspended" }, "fr");

    expect(page.items[0]).toMatchObject({ moderated: true, verified: true, owner: "Awa Diallo", country: "Sénégal" });
    expect(page.items[1]).toMatchObject({ owner: null, verified: false });
    expect(String(db.args("shops", "select")[0]?.[0])).not.toMatch(/amount|subscription|payment/);
  });

  it("suspend, rétablit et vérifie une boutique", async () => {
    await shops.moderateShop(moderator, { id, suspend: true, reason: "abus" }, headers);
    await shops.moderateShop(moderator, { id, suspend: false, reason: "réglé" }, headers);
    db.answer("shops", { data: [{ id }] }, { data: [{ id }] }, { data: [] });
    await shops.verifyShop(admin, { id, verified: true }, headers);
    await shops.verifyShop(admin, { id, verified: false }, headers);
    await expect(shops.verifyShop(admin, { id, verified: true }, headers)).rejects.toMatchObject({ code: "CONFLICT" });

    expect(logged()).toEqual([["shop.suspend", id], ["shop.restore", id], ["shop.verify", id], ["shop.unverify", id]]);
  });

  it("liste les produits avec leur première photo", async () => {
    db.answer("products", {
      data: [
        { id, name: "Plant", description: "d", city: "Diannah", status: "published", created_at: day, shops: { name: "Pépinière" }, product_photos: [{ position: 2, thumbnail_path: "b" }, { position: 1, thumbnail_path: "a" }] },
        { id, name: "Pot", description: "d", city: "Diannah", status: "published", created_at: day, shops: { name: "Pépinière" }, product_photos: [] },
      ],
    });

    const page = await shops.listProductsForReview(moderator, { etat: "published" });

    expect(page.items.map((item) => item.photoUrl)).toEqual(["https://fichiers.test/a", null]);
  });

  it("suspend ou retire un produit, et efface les photos d'un produit retiré", async () => {
    await shops.moderateProduct(moderator, { id, suspend: true, reason: "doute" }, headers);
    await shops.moderateProduct(moderator, { id, suspend: false, reason: "réglé" }, headers);
    db.answer("product_photos", { data: [{ thumbnail_path: "t", medium_path: "m" }] });

    await shops.rejectProduct(moderator, { id, reason: "interdit" }, headers);

    expect(storage.remove).toHaveBeenCalledWith(["t", "m"]);
    expect(db.args("product_photos", "delete")).toHaveLength(1);
    expect(logged()).toEqual([["product.suspend", id], ["product.restore", id], ["product.reject", id]]);
  });

  it("n'inscrit rien quand la base refuse", async () => {
    db.answer("rpc:moderate_shop", { error: { code: "PL409", message: "déjà" } });
    db.answer("rpc:reject_product", { error: { code: "PL404", message: "absent" } });

    await expect(shops.moderateShop(moderator, { id, suspend: true, reason: "x" }, headers)).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(shops.rejectProduct(moderator, { id, reason: "x" }, headers)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(audit).not.toHaveBeenCalled();
  });
});

describe("ce que le public lit", () => {
  const row = { slug: "pluies", titles: { fr: "Les pluies", en: "Rains" }, summaries: { fr: "Résumé" }, published_at: day };

  it("rend une page d'actualités dans la langue demandée, avec le français à défaut", async () => {
    db.answer("articles", { data: Array.from({ length: publicContent.NEWS_PAGE_SIZE + 1 }, () => row) });

    const page = await publicContent.getNews("en", 2);

    expect(page).toMatchObject({ page: 2, more: true });
    expect(page?.items).toHaveLength(publicContent.NEWS_PAGE_SIZE);
    expect(page?.items[0]).toMatchObject({ title: "Rains", summary: "Résumé" });
    expect(db.args("articles", "range")[0]).toEqual([12, 24]);
    expect(db.args("articles", "eq")).toContainEqual(["status", "published"]);
  });

  it("rend un article, et rien pour une adresse inconnue ou mal formée", async () => {
    db.answer("articles", { data: { ...row, bodies: { fr: [{ type: "paragraph", text: "Corps" }] } } }, { data: null });

    await expect(publicContent.getArticle("fr", "pluies")).resolves.toMatchObject({ body: [{ type: "paragraph", text: "Corps" }] });
    await expect(publicContent.getArticle("fr", "absent")).resolves.toBeNull();
    await expect(publicContent.getArticle("fr", "../x")).resolves.toBeNull();
    await expect(publicContent.getArticle("fr", "a".repeat(81))).resolves.toBeNull();
    expect(db.args("articles", "maybeSingle")).toHaveLength(2);
  });

  it("rend l'équipe affichée et les passages rédigés", async () => {
    db.answer("team_members", { data: [{ id, name: "Awa", roles: { fr: "Référente", en: "Lead" }, bios: null }] });
    await expect(publicContent.getTeam("en")).resolves.toEqual([{ id, name: "Awa", role: "Lead", bio: "" }]);

    db.answer("page_sections", { data: { bodies: { fr: [{ type: "paragraph", text: "8 h" }] } } }, { data: null });
    await expect(publicContent.getPageSection("fr", "contact.hours")).resolves.toEqual([{ type: "paragraph", text: "8 h" }]);
    await expect(publicContent.getPageSection("fr", "about.history")).resolves.toEqual([]);
  });

  it("remonte une lecture ratée ou illisible, pour que la dernière page réussie soit gardée", async () => {
    db.answer("articles", { error: { message: "coupure" } }, { data: [{ slug: 1 }] }, { error: { message: "coupure" } });
    db.answer("team_members", { error: { message: "coupure" } });
    db.answer("page_sections", { error: { message: "coupure" } });

    await expect(publicContent.getNews("fr", 1)).rejects.toMatchObject({ code: "INTERNAL" });
    await expect(publicContent.getNews("fr", 1)).rejects.toMatchObject({ code: "INTERNAL" });
    await expect(publicContent.getArticle("fr", "pluies")).rejects.toMatchObject({ code: "INTERNAL" });
    await expect(publicContent.getTeam("fr")).rejects.toMatchObject({ code: "INTERNAL" });
    await expect(publicContent.getPageSection("fr", "contact.hours")).rejects.toMatchObject({ code: "INTERNAL" });
  });
});
