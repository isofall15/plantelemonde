/**
 * L'administration complète contre le Supabase local : mot de passe confirmé, argent réservé aux
 * administrateurs, une entrée de journal par action sensible, journal immuable, et ce que la base
 * cache ou refuse.
 */
import { randomUUID } from "node:crypto";

import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";

import { POST as donationsExport } from "@/app/api/admin/exports/donations/route";
import { POST as plantationsExport } from "@/app/api/admin/exports/plantations/route";
import { POST as subscriptionsExport } from "@/app/api/admin/exports/subscriptions/route";
import { POST as transactionsExport } from "@/app/api/admin/exports/transactions/route";
import { PUT as partnerLogo } from "@/app/api/admin/partners/[id]/logo/route";
import type { CurrentUser } from "@/lib/auth/current-user";
import {
  confirmIdentityAction,
  grantRoleAction,
  reactivateAccountAction,
  removePlantationAction,
  resolveReportAction,
  revokeRoleAction,
  suspendAccountAction,
} from "@/services/admin/actions";
import * as content from "@/services/admin/content-actions";
import { listFinances } from "@/services/admin/finances";
import { listJournal } from "@/services/admin/journal";
import { getAdminOverview } from "@/services/admin/overview";
import { getNews, getArticle, getPageSection, getTeam } from "@/services/content/read";
import { assertOpen, forgetSettings } from "@/services/settings/read";

import {
  anonClient,
  cleanup,
  closePool,
  declaration,
  expectPermissionDenied,
  insertPlantation,
  PASSWORD,
  service,
  sql,
  type AppRole,
} from "../db/helpers/db";
import { person, requestAs, requestHeaders, seenAt, treeWithPhoto, type Incoming, type Person } from "./helpers";

const incoming = vi.hoisted((): Incoming => ({ cookies: [], ip: "10.0.0.1" }));

vi.mock("next/headers", () => ({
  headers: async () => requestHeaders(incoming),
  cookies: async () => ({
    getAll: () => incoming.cookies,
    set: () => {},
    delete: () => {},
  }),
}));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), unstable_cache: <T,>(read: T) => read }));

const config = inject("supabase");

let planter: Person;
let moderator: Person;
let admin: Person;
let superadmin: Person;

const userOf = (who: Person, ...roles: AppRole[]): CurrentUser => ({
  id: who.id,
  email: who.email,
  status: "active",
  roles: ["user", ...roles],
});

const made = { donations: [] as string[], shops: [] as string[], articles: [] as string[], partners: [] as string[], team: [] as string[] };
const tag = randomUUID().slice(0, 8);
const reference = (prefix: string) => `${prefix}-${randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase()}`;

async function donation(status: "succeeded" | "pending" = "succeeded", amount = 10_000, donor = "Donatrice") {
  const tx = reference("DON");
  const [gift] = await sql<{ id: string }>(
    `insert into public.donations (donor_name, donor_email, locale, amount_minor, currency, status, tx_ref, confirmed_at)
     values ($1, $2, 'fr', $3, 'XOF', $4, $5, $6) returning id`,
    [donor, `${tag}@plantelemonde.test`, amount, status, tx, status === "succeeded" ? new Date() : null],
  );
  made.donations.push(gift!.id);
  const [payment] = await sql<{ id: string }>(
    `insert into public.payment_transactions (donation_id, tx_ref, expected_amount_minor, confirmed_amount_minor, currency, status)
     values ($1, $2, $3, $4, 'XOF', $5) returning id`,
    [gift!.id, tx, amount, status === "succeeded" ? amount : null, status],
  );
  return { id: gift!.id, paymentId: payment!.id, tx };
}

/** Une boutique ouverte et payée, avec un produit publié. */
async function shop(ownerId: string) {
  await insertPlantation(ownerId, { status: "approved" });
  const [row] = await sql<{ id: string }>(
    `insert into public.shops (owner_id, name, address, country_code, city, phone, description, status, activated_at)
     values ($1, $2, 'Marché', 'SN', 'Diannah', '+221771234567', 'Plants', 'active', now()) returning id`,
    [ownerId, `Pépinière ${tag}-${made.shops.length}`],
  );
  made.shops.push(row!.id);
  await sql(
    `insert into public.shop_subscriptions (shop_id, tx_ref, status, amount_minor, currency, period_start, expires_at)
     values ($1, $2, 'active', 328000, 'XOF', now() - interval '1 day', now() + interval '20 days')`,
    [row!.id, reference("SUB")],
  );
  const [product] = await sql<{ id: string }>(
    `insert into public.products (shop_id, name, price, currency, description, category_id, country_code, city, whatsapp)
     values ($1, 'Plant de manguier', 2500, 'XOF', 'En pot.', (select min(id) from public.product_categories), 'SN', 'Diannah', '+221771234567')
     returning id`,
    [row!.id],
  );
  return { id: row!.id, productId: product!.id };
}

async function confirm(who: Person) {
  requestAs(incoming, who);
  expect(await confirmIdentityAction({ password: PASSWORD })).toMatchObject({ ok: true });
}

async function lastEntryOf(actorId: string) {
  const [row] = await sql<{ n: string; action: string; entity_id: string }>(
    `select count(*) over () as n, action, entity_id from public.audit_logs
      where actor_id = $1 order by id desc limit 1`,
    [actorId],
  );
  return { count: Number(row?.n ?? 0), action: row?.action, entity: row?.entity_id };
}

/** L'action réussit et ajoute exactement une ligne au journal, à son nom. */
async function writesOneEntry(who: Person, action: string, run: () => Promise<{ ok: boolean }>) {
  requestAs(incoming, who);
  const before = (await lastEntryOf(who.id)).count;
  expect(await run(), action).toMatchObject({ ok: true });
  const after = await lastEntryOf(who.id);
  expect(after.count - before, action).toBe(1);
  expect(after.action).toBe(action);
  return after.entity!;
}

beforeAll(async () => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", config.apiUrl);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", config.anonKey);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", config.serviceRoleKey);
  vi.stubEnv("IP_HASH_SALT", `sel-${randomUUID()}`);
  vi.stubEnv("VERCEL", "1");
  [planter, moderator, admin, superadmin] = await Promise.all([
    person(),
    person(["moderator"]),
    person(["admin"]),
    person(["superadmin"]),
  ]);
});

afterAll(async () => {
  await sql("delete from public.refunds r using public.payment_transactions p where p.id = r.payment_transaction_id and p.donation_id = any($1::uuid[])", [made.donations]);
  await sql("delete from public.payment_transactions where donation_id = any($1::uuid[])", [made.donations]);
  await sql("delete from public.receipts where donation_id = any($1::uuid[])", [made.donations]);
  await sql("delete from public.donations where id = any($1::uuid[])", [made.donations]);
  await sql("delete from public.products where shop_id = any($1::uuid[])", [made.shops]);
  await sql("delete from public.shop_subscriptions where shop_id = any($1::uuid[])", [made.shops]);
  await sql("delete from public.shops where id = any($1::uuid[])", [made.shops]);
  await sql("delete from public.articles where id = any($1::uuid[])", [made.articles]);
  await sql("delete from public.partners where id = any($1::uuid[])", [made.partners]);
  await sql("delete from public.team_members where id = any($1::uuid[])", [made.team]);
  await sql("delete from public.page_sections");
  await sql("delete from public.app_settings");
  vi.unstubAllEnvs();
  await cleanup();
  await closePool();
});

describe("mot de passe confirmé", () => {
  const change = () => grantRoleAction({ id: planter.id, role: "moderator" });

  it("un mauvais mot de passe ne confirme rien", async () => {
    requestAs(incoming, superadmin);
    expect(await confirmIdentityAction({ password: "Pas-le-bon-2026" })).toMatchObject({ error: { code: "INVALID_CREDENTIALS" } });
    expect(await change()).toMatchObject({ error: { code: "REAUTH_REQUIRED" } });
  });

  it("la confirmation vaut pour cette session seulement, et dix minutes", async () => {
    await confirm(superadmin);
    const elsewhere = await import("../db/helpers/session").then(({ sessionOf }) => sessionOf(superadmin));
    requestAs(incoming, { ...superadmin, cookies: elsewhere });
    expect(await change()).toMatchObject({ error: { code: "REAUTH_REQUIRED" } });

    await sql("update public.admin_confirmations set confirmed_at = now() - interval '11 minutes' where user_id = $1", [superadmin.id]);
    requestAs(incoming, superadmin);
    expect(await change()).toMatchObject({ error: { code: "REAUTH_REQUIRED" } });
    expect(await sql("select 1 from public.user_roles where user_id = $1 and role = 'moderator'", [planter.id])).toHaveLength(0);
  });

  it("les confirmations ne se lisent ni ne s'écrivent depuis un navigateur", async () => {
    expectPermissionDenied((await superadmin.client.from("admin_confirmations").select("*").limit(1)).error);
    const forged = await superadmin.client
      .from("admin_confirmations")
      .insert({ user_id: superadmin.id, session_id: randomUUID() });
    expectPermissionDenied(forged.error);
  });
});

describe("supprimer un contenu signalé", () => {
  it("redemande le mot de passe ; classer un signalement sans suite, non", async () => {
    const reviewer = await person(["moderator"]);
    const tree = await treeWithPhoto(planter.id, { status: "approved" });
    const report = () =>
      sql("insert into public.reports (reporter_id, target_type, target_id, reason) values ($1, 'plantation', $2, 'fake')", [
        superadmin.id,
        tree.id,
      ]);
    const decide = (action: "removed" | "dismissed") =>
      resolveReportAction({ target_type: "plantation", target_id: tree.id, action, reason: "Essai." });

    await report();
    requestAs(incoming, reviewer);
    expect(await decide("removed")).toMatchObject({ error: { code: "REAUTH_REQUIRED" } });
    expect(await decide("dismissed")).toMatchObject({ ok: true });
  });
});

describe("argent : administrateurs seulement", () => {
  let gift: Awaited<ReturnType<typeof donation>>;

  beforeAll(async () => {
    gift = await donation();
    await confirm(admin);
    await confirm(moderator);
  });

  const refund = (amount: string, providerReference: string, currency = "XOF") => ({
    transactionId: gift.paymentId,
    amount,
    currency,
    reference: providerReference,
    reason: "Payé deux fois.",
  });

  it("un modérateur ne lit ni les dons, ni les paiements, ni les abonnements, ni les remboursements", async () => {
    for (const table of ["donations", "payment_transactions", "shop_subscriptions", "refunds"] as const) {
      const { data } = await moderator.client.from(table).select("id").limit(5);
      expect(data ?? [], table).toEqual([]);
    }
    requestAs(incoming, moderator);
    await expect(listFinances(userOf(moderator, "moderator"), { vue: "sponsoring" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(await content.recordRefundAction(refund("1", "M-1"))).toMatchObject({ error: { code: "FORBIDDEN" } });
  });

  it("le tableau de bord d'un modérateur ne porte aucun montant", async () => {
    requestAs(incoming, moderator);
    const seen = await getAdminOverview(userOf(moderator, "moderator"));
    expect(seen.business).toBeNull();
    requestAs(incoming, admin);
    const full = await getAdminOverview(userOf(admin, "admin"));
    expect(full.business?.donations).toBeGreaterThan(0);
  });

  it("un remboursement ne dépasse jamais le reçu, ne se note qu'une fois, et clôt le don quand il est entier", async () => {
    requestAs(incoming, admin);
    expect(await content.recordRefundAction(refund("60", "R-1"))).toMatchObject({ ok: true });
    expect(await content.recordRefundAction(refund("60", "R-2"))).toMatchObject({ ok: false });
    expect(await content.recordRefundAction(refund("1", "R-1"))).toMatchObject({ error: { code: "CONFLICT" } });
    expect(await content.recordRefundAction(refund("1", "R-3", "EUR"))).toMatchObject({ error: { code: "VALIDATION_FAILED" } });
    expect((await sql<{ status: string }>("select status from public.donations where id = $1", [gift.id]))[0]?.status).toBe("succeeded");

    expect(await content.recordRefundAction(refund("40", "R-4"))).toMatchObject({ ok: true });
    expect((await sql<{ status: string }>("select status from public.donations where id = $1", [gift.id]))[0]?.status).toBe("refunded");

    const waiting = await donation("pending");
    expect(await content.recordRefundAction({ ...refund("1", "R-5"), transactionId: waiting.paymentId })).toMatchObject({
      error: { code: "CONFLICT" },
    });

    requestAs(incoming, admin);
    const listed = await listFinances(userOf(admin, "admin"), { vue: "remboursements" });
    expect(listed.items.filter((item) => item.label === gift.tx)).toHaveLength(2);
  });

  it("une note de remboursement ne se modifie ni ne s'efface", async () => {
    expectPermissionDenied((await service.from("refunds").update({ amount_minor: 1 }).eq("payment_transaction_id", gift.paymentId)).error);
    expectPermissionDenied((await service.from("refunds").delete().eq("payment_transaction_id", gift.paymentId)).error);
    expectPermissionDenied((await admin.client.from("refunds").delete().eq("payment_transaction_id", gift.paymentId)).error);
  });

  it("l'export des dons neutralise les formules et s'inscrit au journal", async () => {
    await donation("succeeded", 500, "=HYPERLINK(1)");
    requestAs(incoming, admin);
    const before = (await lastEntryOf(admin.id)).count;
    const headers = requestHeaders(incoming);
    headers.set("content-type", "application/json");
    const response = await donationsExport(
      new Request("http://localhost:3000/api/admin/exports/donations", { method: "POST", headers, body: "{}" }),
      { params: Promise.resolve({}) },
    );
    const answer = (await response.json()) as { data: { csv: string; rows: number } };

    expect(response.status).toBe(200);
    expect(answer.data.csv).toContain("'=HYPERLINK(1)");
    expect((await lastEntryOf(admin.id)).count - before).toBe(1);
  });

  it("l'export des plantations ne donne ni position exacte ni planteur", async () => {
    await insertPlantation(planter.id, { status: "approved" });
    requestAs(incoming, admin);
    const headers = requestHeaders(incoming);
    headers.set("content-type", "application/json");
    const response = await plantationsExport(
      new Request("http://localhost:3000/api/admin/exports/plantations", { method: "POST", headers, body: "{}" }),
      { params: Promise.resolve({}) },
    );
    const answer = (await response.json()) as { data: { csv: string } };

    expect(answer.data.csv).not.toMatch(/latitude|longitude/i);
    expect(answer.data.csv).not.toContain(planter.id);
  });
});

describe("une action sensible, une entrée au journal", () => {
  beforeAll(async () => {
    await confirm(admin);
    await confirm(superadmin);
    await confirm(moderator);
  });

  it("comptes et rôles", async () => {
    const target = await person();
    await writesOneEntry(superadmin, "role.grant", () => grantRoleAction({ id: target.id, role: "moderator" }));
    await writesOneEntry(superadmin, "role.revoke", () => revokeRoleAction({ id: target.id, role: "moderator" }));
    await writesOneEntry(admin, "account.suspend", () => suspendAccountAction({ id: target.id, reason: "Essai." }));
    await writesOneEntry(admin, "account.reactivate", () => reactivateAccountAction({ id: target.id, reason: "Essai." }));
  });

  it("contenus : article, équipe, partenaire, page, catégorie, réglage", async () => {
    const article = {
      slug: `essai-${tag}`,
      titleFr: "Les pluies",
      titleEn: "",
      summaryFr: "Résumé.",
      summaryEn: "",
      bodyFr: "Texte <script>alert(1)</script>",
      bodyEn: "",
      status: "draft" as const,
    };
    const id = await writesOneEntry(admin, "article.create", () => content.saveArticleAction(article));
    made.articles.push(id);

    // Un brouillon n'est lu par personne.
    expect((await anonClient().from("articles").select("id").eq("id", id)).data).toEqual([]);
    expect(await getArticle("fr", article.slug)).toBeNull();

    await writesOneEntry(admin, "article.update", () => content.saveArticleAction({ ...article, id, status: "published" }));
    expect((await getArticle("fr", article.slug))?.body).toEqual([{ type: "paragraph", text: "Texte <script>alert(1)</script>" }]);
    expect((await getNews("fr", 1))?.items.map((item) => item.slug)).toContain(article.slug);
    expectPermissionDenied((await admin.client.from("articles").update({ status: "draft" }).eq("id", id)).error);

    expect(await content.saveArticleAction(article)).toMatchObject({ error: { code: "CONFLICT" } });
    await writesOneEntry(admin, "article.delete", () => content.deleteArticleAction({ id, reason: "Essai." }));

    const member = { name: `Awa ${tag}`, roleFr: "Référente", roleEn: "", bioFr: "", bioEn: "", position: 0, active: true };
    const memberId = await writesOneEntry(admin, "team.create", () => content.saveTeamMemberAction(member));
    made.team.push(memberId);
    expect((await getTeam("fr")).map((one) => one.name)).toContain(member.name);
    await writesOneEntry(admin, "team.update", () => content.saveTeamMemberAction({ ...member, id: memberId, active: false }));
    expect((await getTeam("fr")).map((one) => one.name)).not.toContain(member.name);
    await writesOneEntry(admin, "team.delete", () => content.deleteTeamMemberAction({ id: memberId, reason: "Essai." }));

    const partner = { name: `École ${tag}`, descriptionFr: "Ici.", descriptionEn: "", category: "school" as const, website: "", position: 1, active: true };
    const partnerId = await writesOneEntry(admin, "partner.create", () => content.savePartnerAction(partner));
    made.partners.push(partnerId);
    expectPermissionDenied((await admin.client.from("partners").update({ name: "x" }).eq("id", partnerId)).error);
    await writesOneEntry(admin, "partner.update", () => content.savePartnerAction({ ...partner, id: partnerId, active: false }));
    expect((await anonClient().from("partners").select("id").eq("id", partnerId)).data).toEqual([]);

    await writesOneEntry(admin, "page.update", () => content.savePageSectionAction({ key: "contact.hours", bodyFr: "De 8 h à 17 h.", bodyEn: "" }));
    expect(await getPageSection("en", "contact.hours")).toEqual([{ type: "paragraph", text: "De 8 h à 17 h." }]);
    expectPermissionDenied((await admin.client.from("page_sections").delete().eq("key", "contact.hours")).error);

    const [category] = await sql<{ id: number; names: { fr: string; en: string } }>("select id, names from public.product_categories order by id desc limit 1");
    const names = { id: category!.id, nameFr: category!.names.fr, nameEn: category!.names.en };
    await writesOneEntry(admin, "category.update", () => content.saveCategoryAction({ ...names, active: false }));
    await writesOneEntry(admin, "category.update", () => content.saveCategoryAction({ ...names, active: true }));
  });

  it("boutique, produit, commentaire, photo", async () => {
    const seller = await person();
    const own = await shop(seller.id);
    const visible = async () => (await anonClient().from("public_products").select("id").eq("id", own.productId)).data?.length;
    expect(await visible()).toBe(1);

    await writesOneEntry(admin, "shop.verify", () => content.verifyShopAction({ id: own.id, verified: true }));
    const badge = async () => (await anonClient().from("public_shops").select("verified").eq("id", own.id)).data?.[0]?.verified;
    expect(await badge()).toBe(true);
    // Changer l'adresse fait tomber la vérification.
    await sql("update public.shops set address = 'Ailleurs' where id = $1", [own.id]);
    expect(await badge()).toBe(false);

    await writesOneEntry(moderator, "shop.suspend", () => content.moderateShopAction({ id: own.id, suspend: true, reason: "Essai." }));
    expect(await visible()).toBe(0);
    await writesOneEntry(moderator, "shop.restore", () => content.moderateShopAction({ id: own.id, suspend: false, reason: "Essai." }));
    await writesOneEntry(moderator, "product.suspend", () => content.moderateProductAction({ id: own.productId, suspend: true, reason: "Essai." }));
    expect(await visible()).toBe(0);
    await writesOneEntry(moderator, "product.reject", () => content.rejectProductAction({ id: own.productId, reason: "Interdit." }));

    const tree = await treeWithPhoto(planter.id, { status: "approved" });
    const [comment] = await sql<{ id: string }>(
      "insert into public.comments (plantation_id, user_id, content) values ($1, $2, 'Bravo') returning id",
      [tree.id, seller.id],
    );
    await writesOneEntry(moderator, "comment.hide", () => content.moderateCommentAction({ id: comment!.id, action: "hide" }));
    await writesOneEntry(moderator, "comment.restore", () => content.moderateCommentAction({ id: comment!.id, action: "restore" }));
    await writesOneEntry(moderator, "comment.remove", () => content.deleteCommentAction({ id: comment!.id, reason: "Essai." }));

    const photo = async () =>
      (await anonClient().from("public_plantations").select("photo_thumbnail_path, photo_width").eq("id", tree.id)).data?.[0];
    await writesOneEntry(moderator, "gallery.hide", () => content.setPhotoVisibilityAction({ id: tree.id, hidden: true, reason: "Floue." }));
    expect(await photo()).toMatchObject({ photo_thumbnail_path: null, photo_width: null });
    await writesOneEntry(moderator, "gallery.show", () => content.setPhotoVisibilityAction({ id: tree.id, hidden: false, reason: "Erreur." }));
  });

  it("remboursement, exports, signalement et suppression d'un arbre", async () => {
    const gift = await donation();
    await writesOneEntry(admin, "refund.record", () =>
      content.recordRefundAction({ transactionId: gift.paymentId, amount: "100", currency: "XOF", reference: `R-${tag}`, reason: "Essai." }),
    );

    const exports = {
      plantations: plantationsExport,
      donations: donationsExport,
      subscriptions: subscriptionsExport,
      transactions: transactionsExport,
    };
    for (const [kind, handler] of Object.entries(exports)) {
      await writesOneEntry(admin, `export.${kind}`, async () => {
        const headers = requestHeaders(incoming);
        headers.set("content-type", "application/json");
        const response = await handler(
          new Request(`http://localhost:3000/api/admin/exports/${kind}`, { method: "POST", headers, body: "{}" }),
          { params: Promise.resolve({}) },
        );
        return { ok: response.status === 200 };
      });
    }

    const tree = await treeWithPhoto(planter.id, { status: "approved" });
    await sql("insert into public.reports (reporter_id, target_type, target_id, reason) values ($1, 'plantation', $2, 'spam')", [
      admin.id,
      tree.id,
    ]);
    await writesOneEntry(moderator, "report.dismissed", () =>
      resolveReportAction({ target_type: "plantation", target_id: tree.id, action: "dismissed" }),
    );
    const seen = await seenAt(tree.id);
    await writesOneEntry(moderator, "plantation.remove", () =>
      removePlantationAction({ id: tree.id, seen_at: seen, reason: "Essai.", confirm: true }),
    );
  });

  it("logo d'un partenaire", async () => {
    const [partner] = await sql<{ id: string }>(
      "insert into public.partners (name, descriptions, category, position, active) values ($1, '{\"fr\":\"x\"}', 'ngo', 9, true) returning id",
      [`ONG ${tag}`],
    );
    made.partners.push(partner!.id);
    const file = await sharp({ create: { width: 256, height: 256, channels: 4, background: "#2e9e65" } }).webp().toBuffer();
    const form = new FormData();
    form.set("data", "{}");
    form.set("logo", new File([new Uint8Array(file)], "logo.webp", { type: "image/webp" }));
    requestAs(incoming, admin);
    const before = (await lastEntryOf(admin.id)).count;

    const response = await partnerLogo(
      new Request(`http://localhost:3000/api/admin/partners/${partner!.id}/logo`, { method: "PUT", headers: requestHeaders(incoming), body: form }),
      { params: Promise.resolve({ id: partner!.id }) },
    );

    expect(response.status).toBe(200);
    expect((await lastEntryOf(admin.id)).count - before).toBe(1);
    const [stored] = await sql<{ logo_path: string }>("select logo_path from public.partners where id = $1", [partner!.id]);
    expect(stored?.logo_path).toMatch(/\.webp$/);
    await service.storage.from("partner-logos").remove([stored!.logo_path]);
  });
});

describe("journal d'audit", () => {
  it("ne se modifie ni ne s'efface, même par un superadministrateur ou le serveur", async () => {
    for (const client of [service, superadmin.client, admin.client]) {
      expectPermissionDenied((await client.from("audit_logs").update({ action: "autre" }).eq("actor_id", admin.id)).error);
      expectPermissionDenied((await client.from("audit_logs").delete().eq("actor_id", admin.id)).error);
    }
  });

  it("ne se lit pas par un modérateur, et se filtre par action et par personne", async () => {
    expect((await moderator.client.from("audit_logs").select("id").limit(5)).data ?? []).toEqual([]);
    requestAs(incoming, moderator);
    await expect(listJournal(userOf(moderator, "moderator"), {})).rejects.toMatchObject({ code: "FORBIDDEN" });

    requestAs(incoming, admin);
    const page = await listJournal(userOf(admin, "admin"), { acteur: admin.email, action: "refund.record" });
    expect(page.items.length).toBeGreaterThan(0);
    expect(page.items.every((item) => item.action === "refund.record")).toBe(true);
  });
});

describe("réglages", () => {
  it("un réglage enregistré s'applique sans redéploiement, côté serveur et dans la base", async () => {
    await confirm(admin);
    await writesOneEntry(admin, "setting.update", () => content.saveSettingAction({ key: "donations.open", value: false }));
    await expect(assertOpen("donations.open")).rejects.toMatchObject({ code: "FEATURE_CLOSED" });
    await writesOneEntry(admin, "setting.update", () => content.saveSettingAction({ key: "donations.open", value: true }));

    await writesOneEntry(admin, "setting.update", () => content.saveSettingAction({ key: "plantations.daily_limit", value: 1 }));
    const busy = await person();
    expect((await busy.client.from("plantations").insert(await declaration(busy.id))).error).toBeNull();
    const second = await busy.client.from("plantations").insert(await declaration(busy.id));
    expect(second.error).not.toBeNull();

    await sql("delete from public.app_settings");
    forgetSettings();
  });

  it("une clé hors de la liste est refusée par la base elle-même", async () => {
    const refused = await service.from("app_settings").insert({ key: "secret", value: true });
    expect(refused.error?.code).toBe("23514");
    expectPermissionDenied((await admin.client.from("app_settings").select("*").limit(1)).error);
  });
});
