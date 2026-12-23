// Références visuelles de la messagerie : la liste et une conversation, avec des comptes, des dates
// et des textes fixes.
import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import { SIGNED_IN_COOKIE } from "../../src/lib/auth/session-hint";
import { localSupabase, temporaryAccount, trustedClient } from "./helpers/session";
import { discard, type Account } from "./helpers/trees";

test.skip(process.platform !== "linux", "Références produites et comparées sous Linux, dans la CI.");
test.use({ bypassCSP: true, timezoneId: "UTC" });

const at = (minute: number) => new Date(Date.UTC(2026, 11, 1, 10, minute)).toISOString();

let awa: Account;
let ousmane: Account;
let fatou: Account;
let thread: string;

/** Une conversation et ses messages, posés directement : aucune annonce, des dates choisies. */
async function exchange(first: Account, other: Account, lines: [Account, string, number][]): Promise<string> {
  const db = trustedClient();
  const opened = await db.rpc("start_conversation", { p_actor_id: first.id, p_other_id: other.id });
  if (opened.error) throw new Error(`Conversation de test impossible : ${opened.error.message}`);
  const id = opened.data as string;
  const inserted = await db.from("messages").insert(
    lines.map(([author, content, minute]) => ({
      conversation_id: id,
      author_id: author.id,
      client_id: randomUUID(),
      content,
      created_at: at(minute),
    })),
  );
  if (inserted.error) throw new Error(`Messages de test impossibles : ${inserted.error.message}`);
  const dated = await db.from("conversations").update({ last_message_at: at(lines.at(-1)![2]) }).eq("id", id);
  if (dated.error) throw new Error(`Date de conversation impossible : ${dated.error.message}`);
  return id;
}

test.beforeEach(async ({ context, baseURL }) => {
  test.skip(!localSupabase(), "Supabase local requis : npm run db:start");
  [awa, ousmane, fatou] = await Promise.all([
    temporaryAccount(baseURL!),
    temporaryAccount(baseURL!),
    temporaryAccount(baseURL!),
  ]);
  for (const [account, firstName, lastName] of [
    [ousmane, "Ousmane", "Sow"],
    [fatou, "Fatou", "Ndiaye"],
  ] as const) {
    const named = await trustedClient().from("profiles").update({ first_name: firstName, last_name: lastName }).eq("id", account.id);
    if (named.error) throw new Error(`Nom de test impossible : ${named.error.message}`);
  }
  const read = await exchange(awa, fatou, [
    [fatou, "Les plants sont arrivés à la pépinière.", 0],
    [awa, "Très bien, je passe les chercher samedi.", 5],
  ]);
  // Une conversation lue, à côté d'une qui ne l'est pas.
  const seen = await trustedClient()
    .from("conversation_participants")
    .update({ last_read_at: at(6) })
    .eq("conversation_id", read)
    .eq("user_id", awa.id);
  if (seen.error) throw new Error(`Lecture de test impossible : ${seen.error.message}`);
  thread = await exchange(awa, ousmane, [
    [ousmane, "Bonjour ! As-tu planté le manguier près de l’école ?", 10],
    [awa, "Oui, ce matin. Il va bien.", 12],
    [ousmane, "Bravo ! La marche à suivre est ici : www.exemple.sn", 15],
    [ousmane, "Pense à l’arroser ce soir.", 16],
  ]);
  await context.addCookies([...awa.cookies, { name: SIGNED_IN_COOKIE, value: "1", url: baseURL! }]);
});

test.afterEach(async () => {
  if (awa) await Promise.all([discard(awa), discard(ousmane), discard(fatou)]);
});

// La CI compte les appels `toHaveScreenshot` pour savoir combien de références il faut : il y en a
// un écrit par capture, et cette fonction ne fait que préparer la page.
async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    window.scrollTo(0, 0);
  });
  // La barre du bas est fixe : avec une fenêtre aussi haute que la page, elle ne masque rien.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width: page.viewportSize()!.width, height: Math.max(height, page.viewportSize()!.height) });
}

const options = { fullPage: true, animations: "disabled" } as const;

test("la liste des conversations correspond à sa référence visuelle", { tag: "@visual" }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/fr/dashboard/messages", { waitUntil: "networkidle" });
  await expect(page.locator("[data-conversation]")).toHaveCount(2);
  // La cloche n'apparaît qu'une fois la page prête : sans elle, la capture varierait.
  await expect(page.locator("[data-bell]")).toBeVisible();
  await settle(page);
  await expect(page).toHaveScreenshot("messages.png", options);
});

test("une conversation correspond à sa référence visuelle", { tag: "@visual" }, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/fr/dashboard/messages/${thread}`, { waitUntil: "networkidle" });
  await expect(page.locator("[data-message]")).toHaveCount(4);
  await expect(page.locator("[data-bell]")).toBeVisible();
  await settle(page);
  await expect(page).toHaveScreenshot("conversation.png", options);
});
