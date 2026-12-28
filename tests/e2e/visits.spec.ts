// Statistiques de visite sur le build de production : une page vue s'ajoute aux totaux, et seule
// l'administration les lit.
import { expect, test } from "@playwright/test";

import { messages } from "./helpers/pages";
import { expectSoundScreen } from "./helpers/screens";
import { localSupabase, temporaryAccount, trustedClient } from "./helpers/session";
import { discard, type Account } from "./helpers/trees";

const t = messages.fr.admin.visits;

/** Le total des pages « carte » comptées aujourd'hui. */
async function mapViews(): Promise<number> {
  const { data, error } = await trustedClient()
    .from("visit_counts")
    .select("total")
    .eq("day", new Date().toISOString().slice(0, 10))
    .eq("metric", "view")
    .eq("key", "map")
    .maybeSingle();
  if (error) throw new Error(`Totaux illisibles : ${error.message}`);
  return data?.total ?? 0;
}

test.describe("statistiques de visite", () => {
  test.skip(!localSupabase(), "Supabase local requis : npm run db:start");
  test.describe.configure({ timeout: 120_000 });

  const accounts: Account[] = [];
  test.afterAll(async () => {
    for (const account of accounts.splice(0)) await discard(account);
  });

  test("une visite est comptée, et l'administration la montre", async ({ page, context, baseURL }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile", "parcours joué sur téléphone");
    const octet = () => Math.floor(Math.random() * 250) + 1;
    await context.setExtraHTTPHeaders({
      "x-vercel-forwarded-for": `10.${octet()}.${octet()}.${octet()}`,
      "x-vercel-ip-country": "SN",
    });

    const before = await mapViews();
    const answer = page.waitForResponse((response) => response.url().endsWith("/api/visits"));
    await page.goto("/fr/carte");
    expect((await answer).status()).toBe(204);
    await expect.poll(mapViews).toBeGreaterThan(before);
    // Aucun cookie posé pour compter.
    expect((await context.cookies()).map((cookie) => cookie.name)).not.toContainEqual(expect.stringMatching(/visit/i));

    const admin = await temporaryAccount(baseURL!);
    accounts.push(admin);
    const { error } = await trustedClient().from("user_roles").insert({ user_id: admin.id, role: "admin" });
    expect(error).toBeNull();
    await context.addCookies(admin.cookies);

    await page.goto("/fr/admin/frequentation");
    await expect(page.getByRole("heading", { level: 1, name: t.title })).toBeVisible({ timeout: 30_000 });
    for (const name of [t.pages.map, "Sénégal", t.devices.phone]) {
      await expect(page.locator("main").getByText(name, { exact: true })).toBeVisible();
    }
    await expectSoundScreen(page);
  });

  test("un planteur ne voit pas la page", async ({ page, context, baseURL }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile", "parcours joué sur téléphone");
    const planter = await temporaryAccount(baseURL!);
    accounts.push(planter);
    await context.addCookies(planter.cookies);

    await page.goto("/fr/admin/frequentation");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(messages.fr.errors.notFoundTitle, { timeout: 30_000 });
  });
});
