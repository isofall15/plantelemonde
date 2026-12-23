// Le réseau social sur le build de production, avec la base locale : la fiche d'un arbre, les
// réactions, les commentaires, le signalement, la cloche en temps réel et la modération. Chaque test
// a ses propres comptes et ses propres arbres.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

import { expect as baseExpect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";

import { performanceBudget } from "../../src/constants/performance-budget";
import { SIGNED_IN_COOKIE } from "../../src/lib/auth/session-hint";
import { STORAGE_KEY } from "../../src/lib/utils/data-saver";
import { messages } from "./helpers/pages";
import { expectSoundScreen } from "./helpers/screens";
import { localSupabase, sessionCookies, temporaryAccount, trustedClient } from "./helpers/session";
import { discard, plantFor, type Account } from "./helpers/trees";

// Pages rendues à chaque requête : large sur une machine chargée.
const expect = baseExpect.configure({ timeout: 30_000 });

const t = messages.fr.social;
const card = messages.fr.gallery.card;
const news = messages.fr.dashboard.notifications;
const reports = messages.fr.admin.reports;

const treePage = (id: string) => `/fr/galerie/arbre/${id}`;
const comments = (page: Page) => page.locator("[data-comment]");
const reaction = (page: Page, type: string) => page.locator(`[data-reaction="${type}"]`);
const bellCount = (page: Page) => page.locator("[data-bell-count]");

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

/** Les commentaires ne sont demandés qu'une fois leur section à l'écran. */
const openComments = (page: Page) => page.locator("[data-comments]").scrollIntoViewIfNeeded();

test.describe("réseau social", () => {
  test.skip(!localSupabase(), "Supabase local requis : npm run db:start");
  test.describe.configure({ mode: "default", timeout: 180_000 });

  let planter: Account;
  let friend: Account;
  let tree: string;

  test.beforeEach(async ({ context, page, baseURL }) => {
    [planter, friend] = await Promise.all([temporaryAccount(baseURL!), temporaryAccount(baseURL!)]);
    tree = await plantFor(planter.id, { status: "approved", photo: "public", message: "Un manguier pour l’école" });
    await ownAddress(context);
    await page.emulateMedia({ reducedMotion: "reduce" });
  });

  test.afterEach(async () => {
    await trustedClient().from("reports").delete().in("reporter_id", [planter.id, friend.id]);
    await Promise.all([discard(planter), discard(friend)]);
  });

  const commentBy = async (author: Account, content: string) => {
    const { error } = await trustedClient().rpc("add_comment", {
      p_actor_id: author.id,
      p_plantation_id: tree,
      p_content: content,
    });
    if (error) throw new Error(`Commentaire de test impossible : ${error.message}`);
  };

  test("un visiteur lit la fiche et les commentaires, et se voit proposer de se connecter", async ({ page }) => {
    await commentBy(friend, "Quel bel arbre <b>vraiment</b>");
    await page.goto(treePage(tree));

    await expect(page.getByRole("heading", { level: 1 })).toContainText("Manguier");
    await expect(page.getByText("Un manguier pour l’école")).toBeVisible();
    await openComments(page);
    // Le texte est montré tel qu'écrit, sans devenir du HTML.
    await expect(comments(page).first()).toContainText("Quel bel arbre <b>vraiment</b>");
    await expect(page.locator("[data-comment-form]")).toHaveCount(0);

    await reaction(page, "bravo").click();
    const invite = page.locator("[data-login-invite]").first();
    await expect(invite).toBeVisible();
    await expect(invite.getByRole("link", { name: t.login })).toHaveAttribute(
      "href",
      `/fr/connexion?next=${encodeURIComponent(treePage(tree))}`,
    );
    await expectSoundScreen(page);
  });

  test("une personne connectée réagit, commente, signale, puis retire son commentaire", async ({ context, page, baseURL }) => {
    await signIn(context, friend.cookies, baseURL!);
    await page.goto(treePage(tree));

    const bravo = reaction(page, "bravo");
    await expect(bravo).toBeEnabled();
    await bravo.click();
    await expect(bravo).toHaveAttribute("aria-pressed", "true");
    await expect(bravo.locator("[data-reaction-count]")).toHaveText("1");
    await page.reload();
    await expect(bravo).toHaveAttribute("aria-pressed", "true");

    const text = `Courage à toi ${randomUUID().slice(0, 8)}`;
    await page.getByLabel(t.form.label).fill(text);
    await page.getByRole("button", { name: t.form.submit }).click();
    await expect(comments(page).filter({ hasText: text })).toBeVisible();
    await expect(page.getByRole("heading", { name: "1 commentaire" })).toBeVisible();
    await expectSoundScreen(page);

    await page.getByRole("button", { name: t.report.tree }).click();
    const dialog = page.getByRole("dialog", { name: t.report.title });
    await expect(dialog.locator("[data-reason]")).toHaveCount(5);
    // Chaque motif a son dessin.
    await expect(dialog.locator("[data-reason] svg")).toHaveCount(5);
    await expectSoundScreen(page);
    await dialog.getByRole("button", { name: t.report.fake }).click();
    await expect(dialog.getByText(t.report.sent)).toBeVisible();
    await dialog.getByRole("button", { name: t.report.close }).click();

    const mine = comments(page).filter({ hasText: text });
    await mine.getByRole("button", { name: t.comments.delete }).click();
    await mine.getByRole("button", { name: t.comments.confirm }).click();
    await expect(comments(page)).toHaveCount(0);
    await expect(page.getByText(t.comments.deleted)).toBeVisible();
  });

  test("le planteur est prévenu en direct, lit ses nouvelles et les marque comme lues", async ({ context, page, baseURL }) => {
    await signIn(context, planter.cookies, baseURL!);
    await page.goto("/fr/dashboard");
    await expect(page.locator("[data-bell]")).toBeVisible();
    await expect(bellCount(page)).toHaveCount(0);

    // La cloche relit sinon toutes les deux minutes : un changement plus rapide vient du temps réel.
    // En local, le serveur Realtime ne relaie qu'après quelques secondes : on réessaie.
    let sent = 0;
    await expect(async () => {
      await commentBy(friend, `En direct ${(sent += 1)}`);
      await expect(bellCount(page)).toBeVisible({ timeout: 4_000 });
    }).toPass({ timeout: 45_000 });

    await page.locator("[data-bell]").click();
    await expect(page).toHaveURL(/\/fr\/dashboard\/notifications$/);
    await expect(page.getByText(news.comment).first()).toBeVisible();
    await expectSoundScreen(page);

    await page.getByRole("button", { name: news.markAllRead }).click();
    await expect(bellCount(page)).toHaveCount(0);
  });

  test("la modération traite un signalement : le commentaire masqué quitte la fiche", async ({ browser, page, baseURL }) => {
    const text = `Propos à modérer ${randomUUID().slice(0, 8)}`;
    await commentBy(friend, text);

    const reporter = await contextFor(browser, planter.cookies, baseURL!);
    const reporting = await reporter.newPage();
    await reporting.goto(treePage(tree));
    await openComments(reporting);
    const comment = comments(reporting).filter({ hasText: text });
    await comment.getByRole("button", { name: t.report.comment }).click();
    await reporting.getByRole("dialog").getByRole("button", { name: t.report.insult }).click();
    await expect(reporting.getByText(t.report.sent)).toBeVisible();

    const moderator = await contextFor(browser, await sessionCookies("moderator", baseURL!), baseURL!);
    const moderating = await moderator.newPage();
    await moderating.goto("/fr/admin/signalements");
    const group = moderating.locator("[data-report-group]").filter({ hasText: text });
    await expect(group).toBeVisible();
    await expectSoundScreen(moderating);
    await group.getByRole("button", { name: reports.hide }).click();
    await moderating.getByRole("dialog").getByRole("button", { name: reports.hide }).click();
    await expect(group).toHaveCount(0);

    await page.goto(treePage(tree));
    await openComments(page);
    await expect(page.getByText(t.comments.empty)).toBeVisible();

    await Promise.all([reporter.close(), moderator.close()]);
  });

  test("la galerie montre les vrais compteurs et mène à la fiche", async ({ page }) => {
    await commentBy(friend, "Magnifique");
    await trustedClient().rpc("toggle_reaction", { p_actor_id: friend.id, p_plantation_id: tree, p_type: "heart" });

    // Un profil préparé à la première visite : il lit les compteurs d'aujourd'hui.
    await page.goto(`/fr/profil/${planter.id}`);
    const social = page.locator("[data-card-social]");
    await expect(social).toContainText("1 réaction");
    await expect(social).toContainText("1 commentaire");
    await expect(social).toContainText(card.open);
    await expectSoundScreen(page);
    await social.click();
    await expect(page).toHaveURL(treePage(tree));
  });

  // La fiche est générée à la demande : `check:bundle`, qui lit les pages prérendues, ne la voit pas.
  test("la fiche tient dans le budget de JavaScript initial", async ({ request }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile", "le poids ne dépend pas de la taille de l'écran");
    const { measurePages } = await import("../../scripts/check-bundle.mjs");
    const html = await (await request.get(treePage(tree))).text();
    const build = join(__dirname, "../../.next");
    const manifest = JSON.parse(readFileSync(join(build, "build-manifest.json"), "utf8"));
    const sizeOf = (file: string) => gzipSync(readFileSync(join(build, decodeURIComponent(file)))).length;
    const [measure] = measurePages([{ name: "fiche", html }], manifest, sizeOf);

    testInfo.annotations.push({ type: "poids", description: `${(measure!.bytes / 1024).toFixed(1)} Ko` });
    console.log(`fiche d'un arbre : ${(measure!.bytes / 1024).toFixed(1)} Ko de JavaScript initial`);
    expect(measure!.bytes).toBeGreaterThan(0);
    expect(measure!.bytes).toBeLessThanOrEqual(performanceBudget.initialScriptBytes);
  });

  test("un arbre non publié n'a pas de fiche", async ({ page }) => {
    const pending = await plantFor(planter.id, { status: "pending", photo: true });
    const answer = await page.goto(treePage(pending));
    expect(answer?.status()).toBe(404);
  });

  test("en économie de données, les commentaires attendent un appui", async ({ context, page }) => {
    await commentBy(friend, "À la demande");
    await context.addInitScript((key) => localStorage.setItem(key, "on"), STORAGE_KEY);
    const asked: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/api/comments")) asked.push(request.url());
    });
    await page.goto(treePage(tree));
    await openComments(page);
    const show = page.getByRole("button", { name: t.comments.show });
    await expect(show).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(asked).toEqual([]);

    await show.click();
    await expect(comments(page)).toHaveCount(1);
  });
});
