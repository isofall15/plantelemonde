/**
 * Le parcours complet : inscription, connexion, plantation, validation, compteur. Il crée deux
 * comptes et un arbre, puis les efface : PRÉPRODUCTION seulement.
 *
 *   SMOKE_SUPABASE_URL, SMOKE_SUPABASE_SERVICE_ROLE_KEY  du projet Supabase de préproduction
 *   SMOKE_EMAIL  facultatif : modèle d'adresse, « {id} » remplacé (ex. fumee+{id}@exemple.org)
 *
 * La préproduction utilise les clés de test de Turnstile : un vrai anti-robot bloquerait la suite.
 */
import { randomBytes, randomUUID } from "node:crypto";

import { createClient } from "@supabase/supabase-js";
import type { Browser, Page } from "@playwright/test";

import { messages } from "../e2e/helpers/pages";
import { button, chooseBaobab, choosePhoto, heading, next, writePosition } from "../e2e/helpers/wizard";

import { expect, isProduction, test, turnstileResponse } from "./site";

const url = process.env.SMOKE_SUPABASE_URL;
const serviceRoleKey = process.env.SMOKE_SUPABASE_SERVICE_ROLE_KEY;

const fr = messages.fr;

// Mot de passe neuf à chaque exécution : rien à deviner si un compte restait.
const password = `Fumee1-${randomBytes(12).toString("hex")}`;
const address = () => (process.env.SMOKE_EMAIL || "fumee-{id}@plantelemonde.test").replace("{id}", randomUUID().slice(0, 12));

const admin = () =>
  createClient(url!, serviceRoleKey!, { auth: { persistSession: false, autoRefreshToken: false } });

const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });
const submit = (page: Page) => page.locator("main form button[type=submit]");
// Les clés de test de Cloudflare remplissent le champ toutes seules.
const antiRobotReady = (page: Page) => expect(turnstileResponse(page)).toHaveValue(/.+/, { timeout: 30_000 });

async function logIn(page: Page, email: string) {
  await page.goto("/fr/connexion");
  // La connexion ne montre l’anti-robot qu’après plusieurs échecs : rien à attendre ici, sinon le formulaire.
  await expect(submit(page)).toBeEnabled();
  await field(page, fr.auth.fields.email).fill(email);
  await field(page, fr.auth.fields.password).fill(password);
  await submit(page).click();
  await expect(page).toHaveURL(/\/fr\/dashboard$/);
}

const trees = async (page: Page) => {
  // Le paramètre contourne le cache partagé d'une minute de la route.
  const response = await page.request.get(`/api/statistics/summary?fumee=${Date.now()}`);
  expect(response.status()).toBe(200);
  return ((await response.json()) as { data: { trees: number } }).data.trees;
};

async function otherPage(browser: Browser, page: Page): Promise<Page> {
  // Une autre personne, sur un autre appareil ; le cookie de protection de Vercel l'accompagne.
  const cookies = (await page.context().cookies()).filter(({ name }) => name.startsWith("_vercel"));
  const context = await browser.newContext();
  await context.addCookies(cookies);
  return context.newPage();
}

async function discard(userId: string) {
  const db = admin();
  await db.from("plantations").delete().eq("user_id", userId);
  for (const bucket of ["plantation-pending", "plantation-public"]) {
    const folders = (await db.storage.from(bucket).list(userId)).data ?? [];
    for (const folder of folders) {
      const files = (await db.storage.from(bucket).list(`${userId}/${folder.name}`)).data ?? [];
      const paths = files.map((file) => `${userId}/${folder.name}/${file.name}`);
      if (paths.length > 0) await db.storage.from(bucket).remove(paths);
    }
  }
  const { error } = await db.auth.admin.deleteUser(userId);
  expect(error, "compte d'essai à supprimer à la main").toBeNull();
}

test.describe("parcours complet", () => {
  test.skip(!url || !serviceRoleKey, "préproduction : SMOKE_SUPABASE_URL et SMOKE_SUPABASE_SERVICE_ROLE_KEY");
  // Une seule fois : un second essai recommencerait sur un compteur déjà incrémenté.
  test.describe.configure({ retries: 0, timeout: 240_000 });

  test("inscription, connexion, plantation, validation, compteur", async ({ page, browser, baseURL }) => {
    expect(isProduction(baseURL!), "jamais de compte d'essai en production").toBe(false);
    await page.emulateMedia({ reducedMotion: "reduce" });

    const planterEmail = address();
    const moderatorEmail = address();
    const created: string[] = [];

    try {
      await test.step("inscription : formulaire, puis code", async () => {
        await page.goto("/fr/inscription");
        await field(page, fr.auth.fields.lastName).fill("Essai");
        await field(page, fr.auth.fields.firstName).fill("Fumée");
        await field(page, fr.auth.fields.email).fill(planterEmail);
        await field(page, fr.auth.fields.password).fill(password);
        await field(page, fr.auth.fields.confirmPassword).fill(password);
        await antiRobotReady(page);
        await submit(page).click();
        await expect(page).toHaveURL(/\/fr\/verification\?email=/);

        // Faute de boîte aux lettres à lire, l'API d'administration donne le code.
        const { data, error } = await admin().auth.admin.generateLink({ type: "signup", email: planterEmail, password });
        expect(error).toBeNull();
        created.push(data.user!.id);
        await expect(submit(page)).toBeEnabled();
        await field(page, fr.auth.fields.code).fill(data.properties!.email_otp);
        await submit(page).click();
        await expect(page).toHaveURL(/\/fr\/dashboard$/);
      });

      await test.step("connexion, sur un autre appareil", async () => {
        const second = await otherPage(browser, page);
        await logIn(second, planterEmail);
        await second.context().close();
      });

      const before = await trees(page);

      await test.step("plantation, photo et position", async () => {
        const t = fr.plant;
        await page.goto("/fr/planter");
        await choosePhoto(page);
        await next(page);
        await writePosition(page, "12,9234", "-16,7432");
        await next(page);
        await chooseBaobab(page);
        await next(page);
        await expect(page.getByLabel(t.place.country)).toHaveValue("SN");
        await next(page);
        await expect(heading(page, t.details.title)).toBeVisible();
        await next(page);
        await expect(heading(page, t.summary.title)).toBeVisible();
        await button(page, t.summary.submit).click();
        await expect(heading(page, t.done.title)).toBeVisible({ timeout: 60_000 });
      });

      await test.step("validation par un compte de modération", async () => {
        const made = await admin().auth.admin.createUser({
          email: moderatorEmail,
          password,
          email_confirm: true,
          user_metadata: { first_name: "Fumée", last_name: "Modération" },
        });
        expect(made.error).toBeNull();
        const moderatorId = made.data.user!.id;
        created.push(moderatorId);
        expect((await admin().from("user_roles").insert({ user_id: moderatorId, role: "moderator" })).error).toBeNull();

        const tree = await admin().from("plantations").select("id").eq("user_id", created[0]!).single();
        expect(tree.error).toBeNull();

        const review = await otherPage(browser, page);
        await logIn(review, moderatorEmail);
        await review.goto(`/fr/admin/plantations/${tree.data!.id}`);
        await button(review, fr.admin.review.actions.approve).click();
        await expect(review).toHaveURL(/fait=approve/);
        await review.context().close();
      });

      await test.step("le compteur a monté", async () => {
        await expect.poll(() => trees(page), { timeout: 120_000 }).toBeGreaterThanOrEqual(before + 1);
      });
    } finally {
      // Le modérateur d'abord : l'arbre porte sa signature.
      for (const userId of created.reverse()) await discard(userId);
    }
  });
});
