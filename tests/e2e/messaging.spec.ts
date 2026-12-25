// La messagerie sur le build de production, avec la base locale et deux personnes, chacune dans son
// navigateur : envoi et réception en direct, lecture, blocage, signalement, repli sans temps réel,
// envoi hors ligne, chiffrement de bout en bout et code de secours. Chaque test a ses propres comptes.
import { randomUUID } from "node:crypto";

import { expect as baseExpect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";

import { SIGNED_IN_COOKIE } from "../../src/lib/auth/session-hint";
import { formatRecoveryCode } from "../../src/lib/messaging/recovery";
import { giveKey, installKey, sealFor, type TestKey } from "./helpers/keys";
import { messages } from "./helpers/pages";
import { expectSoundScreen } from "./helpers/screens";
import { localSupabase, PASSWORD, sessionCookies, temporaryAccount, trustedClient } from "./helpers/session";
import { discard, plantFor, type Account } from "./helpers/trees";

// Pages rendues à chaque requête, et relecture toutes les 15 secondes sans temps réel.
const expect = baseExpect.configure({ timeout: 40_000 });

const t = messages.fr.messaging;
const reports = messages.fr.admin.reports;
const reauth = messages.fr.admin.reauth;
const report = messages.fr.social.report;

const threadPage = (id: string) => `/fr/dashboard/messages/${id}`;
const bubbles = (page: Page) => page.locator("[data-message]");
const field = (page: Page) => page.locator("[data-message-form] textarea");
const bellCount = (page: Page) => page.locator("[data-bell-count]");

/** Le nom de l'événement d'une trame Realtime : binaire (diffusion depuis la base) ou texte. */
function eventOf(frame: string | Buffer): string | null {
  if (typeof frame === "string") return /"event":"(\w+)"/.exec(frame)?.[1] ?? null;
  // Trame binaire : type 4, longueur du canal, longueur de l'événement, puis après 5 octets, les deux.
  if (frame[0] !== 4) return null;
  const start = 5 + frame[1]!;
  return frame.subarray(start, start + frame[2]!).toString("utf8");
}

const ownAddress = async (context: BrowserContext) => {
  const octet = () => Math.floor(Math.random() * 250) + 1;
  await context.setExtraHTTPHeaders({ "x-vercel-forwarded-for": `10.${octet()}.${octet()}.${octet()}` });
};

/** La session, avec le témoin lisible que la connexion pose : sans lui, la page se croit visitée. */
const signIn = (context: BrowserContext, cookies: Awaited<ReturnType<typeof sessionCookies>>, baseURL: string) =>
  context.addCookies([...cookies, { name: SIGNED_IN_COOKIE, value: "1", url: baseURL }]);

/** Une seconde personne, dans son propre navigateur. */
async function contextFor(browser: Browser, cookies: Awaited<ReturnType<typeof sessionCookies>>, baseURL: string) {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, reducedMotion: "reduce" });
  await ownAddress(context);
  await signIn(context, cookies, baseURL);
  return context;
}

/** Les clés des comptes du test en cours. */
const keys = new Map<string, TestKey>();

async function send(page: Page, content: string) {
  await field(page).fill(content);
  await page.locator("[data-message-form]").getByRole("button", { name: t.input.send }).click();
}

async function openConversation(from: Account, to: Account): Promise<string> {
  const { data, error } = await trustedClient().rpc("start_conversation", { p_actor_id: from.id, p_other_id: to.id });
  if (error) throw new Error(`Conversation de test impossible : ${error.message}`);
  return data as string;
}

async function say(author: Account, conversationId: string, content: string): Promise<void> {
  const db = trustedClient();
  const other = await db
    .from("conversation_participants")
    .select("user_id")
    .eq("conversation_id", conversationId)
    .neq("user_id", author.id)
    .single();
  if (other.error) throw new Error(`Conversation de test illisible : ${other.error.message}`);
  const { clientId, content: ciphertext, sealed } = await sealFor(
    keys.get(author.id)!,
    keys.get(other.data.user_id)!,
    conversationId,
    content,
  );
  const { error } = await db.rpc("send_message", {
    p_actor_id: author.id,
    p_conversation_id: conversationId,
    p_client_id: clientId,
    p_content: ciphertext,
    p_salt: sealed.salt,
    p_iv: sealed.iv,
    p_sender_key: sealed.senderKey,
    p_recipient_key: sealed.recipientKey,
  });
  if (error) throw new Error(`Message de test impossible : ${error.message}`);
}

test.describe("messagerie", () => {
  test.skip(!localSupabase(), "Supabase local requis : npm run db:start");
  test.describe.configure({ mode: "default", timeout: 180_000 });

  let awa: Account;
  let ousmane: Account;

  test.beforeEach(async ({ context, page, baseURL }) => {
    [awa, ousmane] = await Promise.all([temporaryAccount(baseURL!), temporaryAccount(baseURL!)]);
    for (const account of [awa, ousmane]) keys.set(account.id, await giveKey(account.id));
    await ownAddress(context);
    await page.emulateMedia({ reducedMotion: "reduce" });
  });

  /** Le navigateur de cette personne : sa session et la clé de son appareil. */
  async function arrive(context: BrowserContext, page: Page, account: Account, baseURL: string) {
    await signIn(context, account.cookies, baseURL);
    await installKey(page, keys.get(account.id)!);
  }

  test.afterEach(async () => {
    await trustedClient().from("reports").delete().in("reporter_id", [awa.id, ousmane.id]);
    await Promise.all([discard(awa), discard(ousmane)]);
  });

  test("un visiteur d'un profil est invité à se connecter avant d'écrire", async ({ page }) => {
    await plantFor(ousmane.id, { status: "approved", photo: "public" });
    await page.goto(`/fr/profil/${ousmane.id}`);
    // La page publique n'emporte pas les textes des conversations.
    expect(await page.content()).not.toContain(t.thread.blockedMe);
    await page.getByRole("button", { name: t.new.button }).click();
    await expect(page.getByText(t.new.loginPrompt)).toBeVisible();
    await expect(page.getByRole("link", { name: t.new.login })).toHaveAttribute(
      "href",
      `/fr/connexion?next=${encodeURIComponent(`/fr/profil/${ousmane.id}`)}`,
    );
    await expectSoundScreen(page);
  });

  test("écrire depuis un profil, puis échanger à deux navigateurs et lire", async ({ browser, context, page, baseURL }) => {
    await plantFor(ousmane.id, { status: "approved", photo: "public" });
    await arrive(context, page, awa, baseURL!);
    const other = await contextFor(browser, ousmane.cookies, baseURL!);
    const friend = await other.newPage();
    await installKey(friend, keys.get(ousmane.id)!);
    await friend.goto("/fr/dashboard/messages");
    await expect(friend.locator("[data-encryption-notice]")).toHaveText(t.encryption.notice);
    await expect(friend.getByText(t.empty)).toBeVisible();
    await expectSoundScreen(friend);

    await page.goto(`/fr/profil/${ousmane.id}`);
    await page.getByRole("button", { name: t.new.button }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expectSoundScreen(page);
    await expect(dialog.locator("[data-encryption-notice]")).toContainText("Chiffré de bout en bout");
    await dialog.getByLabel(t.input.label).fill("Bonjour, tes manguiers sont beaux !");
    await dialog.getByRole("button", { name: t.input.send }).click();
    await expect(page).toHaveURL(/\/fr\/dashboard\/messages\/[0-9a-f-]{36}$/);
    await expect(bubbles(page)).toContainText(["Bonjour, tes manguiers sont beaux !"]);
    await expect(page.locator("[data-encryption-notice]")).toHaveText(t.encryption.notice);
    // La base n'a que du texte chiffré.
    const id = page.url().split("/").at(-1)!;
    const kept = await trustedClient().from("messages").select("content, cipher_version").eq("conversation_id", id);
    expect(kept.data).toEqual([expect.objectContaining({ cipher_version: 1 })]);
    expect(JSON.stringify(kept.data)).not.toContain("manguiers");

    // De l'autre côté, la conversation apparaît sans recharger, avec la cloche et le titre.
    const row = friend.locator("[data-conversation]");
    await expect(row).toContainText("tes manguiers sont beaux");
    await expect(row).toHaveAttribute("data-unread", "1");
    await expect(bellCount(friend)).toHaveText("1");
    await expect(friend).toHaveTitle(/^\(1\) /);

    await row.click();
    await expect(bubbles(friend)).toHaveCount(1);
    // Ouvrir la conversation, c'est la lire.
    await expect(bellCount(friend)).toHaveCount(0);
    await send(friend, "Merci ! Regarde www.exemple.sn <b>vite</b>");
    await expect(bubbles(friend)).toHaveCount(2);

    await expect(bubbles(page)).toHaveCount(2);
    await expect(page.locator("[data-announcement]")).toContainText("Nouveau message de Awa Diatta");
    // Du texte : ni HTML, ni lien, et une mise en garde sur l'adresse.
    await expect(bubbles(page).last()).toContainText("www.exemple.sn <b>vite</b>");
    await expect(page.locator("[data-message] a")).toHaveCount(0);
    await expect(page.locator("[data-link-warning]")).toHaveText(t.thread.link);
    await expectSoundScreen(page);
    await other.close();
  });

  test("un message arrive en direct par le canal de la personne", async ({ context, page, baseURL }) => {
    const id = await openConversation(awa, ousmane);
    await say(awa, id, "Premier mot");
    await arrive(context, page, awa, baseURL!);
    let signals = 0;
    page.on("websocket", (socket) => {
      socket.on("framereceived", ({ payload }) => {
        if (eventOf(payload) === "message") signals += 1;
      });
    });
    await page.goto(threadPage(id));
    await expect(bubbles(page)).toHaveCount(1);

    // En local, le serveur Realtime ne relaie qu'après quelques secondes : on réessaie.
    let sent = 0;
    await expect(async () => {
      await say(ousmane, id, `En direct ${(sent += 1)}`);
      await baseExpect.poll(() => signals, { timeout: 4_000 }).toBeGreaterThan(0);
    }).toPass({ timeout: 45_000 });
    await expect(bubbles(page).filter({ hasText: `En direct ${sent}` })).toBeVisible();
  });

  test("sans temps réel, la conversation se relit à intervalles", async ({ context, page, baseURL }) => {
    const id = await openConversation(awa, ousmane);
    await say(awa, id, "Premier mot");
    await arrive(context, page, awa, baseURL!);
    await page.routeWebSocket(/\/realtime\//, (socket) => void socket.close());
    await page.goto(threadPage(id));
    await expect(bubbles(page)).toHaveCount(1);

    await say(ousmane, id, "Relu sans temps réel");
    await expect(bubbles(page).filter({ hasText: "Relu sans temps réel" })).toBeVisible();
  });

  test("un message écrit hors ligne part au retour du réseau, une seule fois", async ({ context, page, baseURL }) => {
    const id = await openConversation(awa, ousmane);
    await say(ousmane, id, "Tu viens demain ?");
    await arrive(context, page, awa, baseURL!);
    await page.goto(threadPage(id));
    await expect(bellCount(page)).toHaveCount(0);
    await expect(bubbles(page)).toHaveCount(1);

    await context.setOffline(true);
    await send(page, "Oui, à huit heures.");
    await expect(page.locator('[data-queued="pending"]')).toContainText("Oui, à huit heures.");
    await expect(page.getByText(t.errors.queued)).toBeVisible();
    await expect(page.locator("[data-sync-status]")).toContainText("1 message à envoyer");
    await expect(field(page)).toHaveValue("");

    await context.setOffline(false);
    await expect(page.locator("[data-queued]")).toHaveCount(0);
    await expect(bubbles(page)).toHaveCount(2);
    const stored = await trustedClient().from("messages").select("id").eq("conversation_id", id).eq("author_id", awa.id);
    expect(stored.data).toHaveLength(1);
  });

  test("bloquer coupe l'échange des deux côtés, débloquer le rétablit", async ({ browser, context, page, baseURL }) => {
    const id = await openConversation(awa, ousmane);
    await say(awa, id, "Bonjour");
    await arrive(context, page, awa, baseURL!);
    await page.goto(threadPage(id));
    await expect(field(page)).toBeVisible();

    const other = await contextFor(browser, ousmane.cookies, baseURL!);
    const friend = await other.newPage();
    await installKey(friend, keys.get(ousmane.id)!);
    await friend.goto(threadPage(id));
    await friend.locator("[data-thread-options]").click();
    await expectSoundScreen(friend);
    await friend.locator('[data-action="block"]').click();
    await expect(friend.getByRole("dialog")).toContainText(t.thread.blockConfirm);
    await friend.locator("[data-confirm]").click();
    await expect(friend.locator("[data-closed]")).toHaveText(t.thread.blockedByMe);
    await expect(field(friend)).toHaveCount(0);

    // La personne bloquée l'apprend en essayant d'écrire.
    await send(page, "Tu es là ?");
    await expect(page.locator("[data-closed]")).toHaveText(t.thread.blockedMe);
    await expect(bubbles(page)).toHaveCount(1);

    await friend.locator("[data-thread-options]").click();
    await friend.locator('[data-action="unblock"]').click();
    await expect(field(friend)).toBeVisible();
    await other.close();
  });

  test("un message signalé est le seul que la modération voit, et elle le retire", async ({ browser, context, page, baseURL }) => {
    const id = await openConversation(awa, ousmane);
    const secret = `Entre nous ${randomUUID().slice(0, 8)}`;
    const insult = `Propos à modérer ${randomUUID().slice(0, 8)}`;
    await say(awa, id, secret);
    await say(awa, id, insult);
    await arrive(context, page, ousmane, baseURL!);
    await page.goto(threadPage(id));

    await bubbles(page).filter({ hasText: insult }).getByRole("button", { name: t.thread.report }).click();
    const dialog = page.getByRole("dialog", { name: report.title });
    await expect(dialog).toContainText(t.thread.reportNote);
    await dialog.getByRole("button", { name: report.insult }).click();
    await expect(dialog.getByText(report.sent)).toBeVisible();

    const moderator = await contextFor(browser, await sessionCookies("moderator", baseURL!), baseURL!);
    const moderating = await moderator.newPage();
    await moderating.goto("/fr/admin/signalements");
    const group = moderating.locator("[data-report-group]").filter({ hasText: insult });
    await expect(group).toContainText(reports.messageOnly);
    await expect(moderating.getByText(secret)).toHaveCount(0);
    await expectSoundScreen(moderating);
    await group.getByRole("button", { name: reports.remove }).click();
    const confirm = moderating.getByRole("dialog");
    await confirm.getByRole("button", { name: reports.remove }).click();
    // Retirer un contenu signalé demande de redonner son mot de passe.
    await confirm.getByLabel(reauth.password, { exact: true }).fill(PASSWORD);
    await confirm.getByRole("button", { name: reports.remove }).click();
    await expect(confirm).toHaveCount(0);
    await expect(group).toHaveCount(0);

    await page.reload();
    await expect(bubbles(page)).toContainText([secret]);
    await expect(bubbles(page)).toHaveCount(1);
    await moderator.close();
  });

  test("la conversation d'autrui n'existe pas pour les autres, modération comprise", async ({ context, page, baseURL }) => {
    const id = await openConversation(awa, ousmane);
    await say(awa, id, "Personnel");
    await signIn(context, await sessionCookies("moderator", baseURL!), baseURL!);
    const response = await page.goto(threadPage(id));
    expect(response?.status()).toBe(404);
    await expect(page.getByText("Personnel")).toHaveCount(0);
  });

  test("un nom très long ne prend pas plus de deux lignes en haut de la conversation", async ({ context, page, baseURL }) => {
    // Cent caractères au plus par champ, dont un mot sans espace.
    const lastName = "Ndiayekhouledialloba".repeat(4);
    const renamed = await trustedClient()
      .from("profiles")
      .update({ first_name: "Mamadou Abdoulaye Cheikh Ibrahima Seydina Ousmane", last_name: lastName })
      .eq("id", ousmane.id)
      .select("id");
    if (renamed.error || renamed.data.length !== 1) throw new Error("Nom de test impossible à poser");
    const id = await openConversation(awa, ousmane);
    await say(awa, id, "Bonjour");
    await arrive(context, page, awa, baseURL!);
    await page.goto(threadPage(id));

    const title = page.getByRole("heading", { level: 1 });
    // Le nom entier reste lu par les lecteurs d'écran.
    await expect(title).toContainText(lastName);
    const lines = await title.evaluate((node) => node.getBoundingClientRect().height / parseFloat(getComputedStyle(node).lineHeight));
    expect(Math.round(lines)).toBeLessThanOrEqual(2);
    await expectSoundScreen(page);
  });

  test("à la première ouverture, le code de secours est montré jusqu'à ce qu'il soit gardé", async ({
    context,
    page,
    baseURL,
  }) => {
    const newcomer = await temporaryAccount(baseURL!);
    try {
      await signIn(context, newcomer.cookies, baseURL!);
      await page.goto("/fr/dashboard/messages");
      const dialog = page.getByRole("dialog", { name: t.code.title });
      await expect(dialog).toContainText(t.code.lead);
      const code = (await dialog.locator("[data-recovery-code]").getAttribute("data-recovery-code"))!;
      expect(code).toMatch(/^\d{24}$/);
      await expectSoundScreen(page);

      // Fermée sans confirmer, l'alerte revient avec le même code.
      await dialog.getByRole("button", { name: t.code.close }).click();
      await page.reload();
      await expect(dialog.locator(`[data-recovery-code="${code}"]`)).toBeVisible();
      await dialog.locator("[data-code-kept]").click();
      await expect(dialog).toHaveCount(0);
      await page.reload();
      await expect(page.locator("[data-encryption-notice]")).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(0);

      // Le serveur n'a gardé ni le code ni la clé en clair.
      const vault = await trustedClient().from("messaging_vaults").select("*").eq("user_id", newcomer.id).single();
      expect(JSON.stringify(vault.data)).not.toContain(code);
      expect(vault.data?.confirmed_at).not.toBeNull();
    } finally {
      await discard(newcomer);
    }
  });

  test("sur un autre appareil, le code rouvre les messages ; perdu, un nouveau repart de zéro", async ({
    browser,
    context,
    page,
    baseURL,
  }) => {
    const id = await openConversation(awa, ousmane);
    await say(ousmane, id, "Rendez-vous à la pépinière");
    // Un appareil neuf : la session, sans la clé.
    await signIn(context, awa.cookies, baseURL!);
    await page.goto(threadPage(id));

    const panel = page.locator("[data-unlock-panel]");
    await expect(panel).toBeVisible();
    await expect(bubbles(page)).toContainText([t.encryption.unreadable]);
    await expect(field(page)).toHaveCount(0);
    await expectSoundScreen(page);

    const code = panel.locator("[data-code-field]");
    await code.fill("1111 1111 1111 1111 1111 1111");
    await panel.getByRole("button", { name: t.unlock.submit }).click();
    await expect(panel).toContainText(t.unlock.wrong);
    await code.fill(formatRecoveryCode(keys.get(awa.id)!.code));
    await panel.getByRole("button", { name: t.unlock.submit }).click();
    await expect(panel).toHaveCount(0);
    await expect(bubbles(page)).toContainText(["Rendez-vous à la pépinière"]);
    await send(page, "D'accord.");
    await expect(bubbles(page)).toHaveCount(2);

    // Un autre appareil encore, et le code est perdu.
    const other = await contextFor(browser, awa.cookies, baseURL!);
    const second = await other.newPage();
    await second.goto(threadPage(id));
    await second.locator("[data-lost-code]").click();
    await expect(second.locator("[data-unlock-panel]")).toContainText(t.unlock.lostExplain);
    await second.locator("[data-new-code]").click();
    const dialog = second.getByRole("dialog", { name: t.code.title });
    await dialog.locator("[data-code-kept]").click();
    await expect(dialog).toHaveCount(0);
    await expect(bubbles(second)).toContainText([t.encryption.unreadable, t.encryption.unreadable]);
    await expect(field(second)).toBeVisible();
    await other.close();
  });

  test("on ne peut pas écrire à quelqu'un qui n'a pas encore sa clé", async ({ context, page, baseURL }) => {
    const sleeping = await temporaryAccount(baseURL!);
    try {
      const id = await openConversation(awa, sleeping);
      await arrive(context, page, awa, baseURL!);
      await page.goto(threadPage(id));
      await expect(page.locator("[data-closed]")).toHaveText(t.thread.noKey);
      await expect(field(page)).toHaveCount(0);
    } finally {
      await discard(sleeping);
    }
  });

  test("l'historique remonte, et la saisie reste au-dessus de la barre du bas", async ({ context, page, baseURL }, testInfo) => {
    const id = await openConversation(awa, ousmane);
    const db = trustedClient();
    const rows = Array.from({ length: 45 }, (_, index) => ({
      conversation_id: id,
      author_id: index % 2 ? awa.id : ousmane.id,
      client_id: randomUUID(),
      content: `Message numéro ${index + 1}`,
      created_at: new Date(Date.UTC(2026, 11, 1, 10, index)).toISOString(),
    }));
    const inserted = await db.from("messages").insert(rows);
    if (inserted.error) throw new Error(`Messages de test impossibles : ${inserted.error.message}`);
    await db.from("conversations").update({ last_message_at: rows.at(-1)!.created_at }).eq("id", id);
    await arrive(context, page, awa, baseURL!);
    await page.goto(threadPage(id));

    await expect(bubbles(page)).toHaveCount(30);
    // La conversation s'ouvre sur les derniers messages, et le nom de la personne reste affiché.
    await expect(bubbles(page).last()).toBeInViewport();
    await expect(page.getByRole("heading", { level: 1 })).toBeInViewport({ ratio: 1 });
    const [header, title] = await Promise.all([
      page.locator("header[data-site-chrome]").boundingBox(),
      page.locator("[data-thread-header]").boundingBox(),
    ]);
    // Rangé sous l'en-tête du site, sans passer dessous.
    expect(title!.y).toBeGreaterThanOrEqual(header!.y + header!.height - 2);

    const assertInputClear = async () => {
      const form = (await page.locator("[data-message-form]").boundingBox())!;
      const height = page.viewportSize()!.height;
      expect(form.y + form.height).toBeLessThanOrEqual(height);
      const bar = page.locator("nav.fixed.bottom-0");
      if (await bar.isVisible()) expect(form.y + form.height).toBeLessThanOrEqual((await bar.boundingBox())!.y);
    };
    await assertInputClear();
    if (testInfo.project.name === "mobile") {
      // Le clavier du téléphone réduit la hauteur visible.
      await field(page).focus();
      await page.setViewportSize({ width: 375, height: 460 });
      await assertInputClear();
      await page.setViewportSize({ width: 375, height: 812 });
    }

    await page.locator("[data-older]").click();
    await expect(bubbles(page)).toHaveCount(45);
    await expect(page.locator("[data-older]")).toHaveCount(0);
    // En haut de page, aucun bouton n'est à cheval sous les en-têtes collants : axe le compterait trop petit.
    await page.evaluate(() => window.scrollTo(0, 0));
    await expectSoundScreen(page);
  });
});
