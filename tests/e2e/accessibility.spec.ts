// Accessibilité de toutes les pages, sur téléphone et sur ordinateur : axe au niveau AA, aucun
// débordement, un seul titre de page. La liste est tirée de routing.pathnames : une page ajoutée
// sans être visitée ici fait échouer le premier essai.
import { randomUUID } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";
import pg from "pg";

import { routing } from "../../src/i18n/routing";
import { expectSoundScreen } from "./helpers/screens";
import { localSupabase, temporaryAccount, trustedClient } from "./helpers/session";
import { discard, plantFor, type Account } from "./helpers/trees";

const supabase = localSupabase();

// Comme dans src/services/content/read.ts : un article de plus qu'une page en ouvre une deuxième.
const NEWS_PAGE_SIZE = 12;

type Route = keyof typeof routing.pathnames;

const visitorRoutes = [
  "/",
  "/a-propos",
  "/actualites",
  "/actualites/[slug]",
  "/actualites/page/[page]",
  "/partenaires",
  "/contact",
  "/mentions-legales",
  "/politique-de-confidentialite",
  "/carte",
  "/galerie",
  "/galerie/arbre/[id]",
  "/profil/[id]",
  "/statistiques",
  "/statistiques/pays/[page]",
  "/marketplace",
  "/marketplace/[id]",
  "/boutique/[id]",
  "/sponsoring",
  "/connexion",
  "/inscription",
  "/verification",
  "/mot-de-passe-oublie",
  "/reinitialiser-mot-de-passe",
  "/hors-ligne",
  "/hors-ligne/planter",
] as const satisfies readonly Route[];

const userRoutes = [
  "/planter",
  "/profil",
  "/dashboard",
  "/dashboard/plantations",
  "/dashboard/plantations/[id]",
  "/dashboard/plantations/[id]/corriger",
  "/dashboard/parametres",
  "/dashboard/notifications",
  "/dashboard/sponsoring",
  "/dashboard/messages",
  "/dashboard/boutiques",
  "/dashboard/boutiques/nouvelle",
  "/dashboard/boutiques/[id]",
  "/dashboard/boutiques/[id]/produits",
  "/dashboard/boutiques/[id]/produits/nouveau",
  "/dashboard/boutiques/[id]/produits/[productId]",
] as const satisfies readonly Route[];

const adminRoutes = Object.keys(routing.pathnames).filter(
  (route): route is Route => route === "/admin" || route.startsWith("/admin/"),
);

/** Les pages qu'il faut atteindre autrement : leur essai vérifie déjà leur accessibilité, ou elles n'affichent rien. */
const coveredElsewhere: Partial<Record<Route, string>> = {
  "/boutique": "renvoie vers la marketplace (seo.spec.ts)",
  "/galerie/page/[page]": "gallery.spec.ts",
  "/sponsoring/retour": "donations.spec.ts, après un paiement",
  "/sponsoring/recu": "donations.spec.ts, avec un lien de reçu signé",
  "/dashboard/messages/[id]": "messaging.spec.ts, avec les clés de chiffrement",
};

test("chaque page du site est visitée ici, ou dit où elle l'est", () => {
  const listed = [...visitorRoutes, ...userRoutes, ...adminRoutes, ...Object.keys(coveredElsewhere)];
  expect([...listed].sort()).toEqual(Object.keys(routing.pathnames).sort());
});

async function query<Row extends pg.QueryResultRow = pg.QueryResultRow>(text: string, values: unknown[] = []) {
  const client = new pg.Client({ connectionString: supabase!.dbUrl });
  await client.connect();
  try {
    return (await client.query<Row>(text, values)).rows;
  } finally {
    await client.end();
  }
}

test.describe("accessibilité de toutes les pages", () => {
  test.skip(!supabase, "Supabase local requis : npm run db:start");
  test.describe.configure({ mode: "serial", timeout: 600_000 });

  const tag = randomUUID().slice(0, 8);
  let owner: Account;
  let admin: Account;
  const values: Record<string, Record<string, string>> = {};

  test.beforeAll(async ({ baseURL }) => {
    owner = await temporaryAccount(baseURL!);
    admin = await temporaryAccount(baseURL!);
    const granted = await trustedClient().from("user_roles").insert({ user_id: admin.id, role: "admin" });
    if (granted.error) throw new Error(`Rôle de test impossible : ${granted.error.message}`);

    const tree = await plantFor(owner.id, { status: "approved", photo: "public", city: "Diannah" });
    const correction = await plantFor(owner.id, {
      status: "rejected",
      correction: true,
      note: "Reprenez la photo de plus loin.",
      photo: true,
      city: "Diannah",
    });
    const [shop] = await query<{ id: string }>(
      `insert into public.shops (owner_id, name, address, country_code, city, phone, description, status, activated_at)
       values ($1, $2, 'Marché', 'SN', 'Diannah', '+221771234567', 'Plants', 'active', now()) returning id`,
      [owner.id, `Pépinière ${tag}`],
    );
    await query(
      `insert into public.shop_subscriptions (shop_id, tx_ref, status, amount_minor, currency, period_start, expires_at)
       values ($1, $2, 'active', 328000, 'XOF', now() - interval '1 day', now() + interval '20 days')`,
      [shop!.id, `SUB-${randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase()}`],
    );
    const [product] = await query<{ id: string }>(
      `insert into public.products (shop_id, name, price, currency, description, category_id, country_code, city, whatsapp)
       values ($1, $2, 2500, 'XOF', 'En pot.', (select min(id) from public.product_categories where active), 'SN', 'Diannah', '+221771234567')
       returning id`,
      [shop!.id, `Plant de baobab ${tag}`],
    );
    const [article] = await query<{ id: string }>(
      `insert into public.articles (slug, titles, summaries, bodies, status, published_at)
       select $1 || '-' || n, jsonb_build_object('fr', 'Saison des pluies ' || n),
              jsonb_build_object('fr', 'Les premiers plants sont en terre.'),
              '{"fr":[{"type":"paragraph","text":"Les plants sont en terre."}]}'::jsonb,
              'published', now() - make_interval(mins => n)
       from generate_series(1, $2::int) as n returning id`,
      [`a11y-${tag}`, NEWS_PAGE_SIZE + 1],
    );

    values["/actualites/[slug]"] = { slug: `a11y-${tag}-1` };
    values["/actualites/page/[page]"] = { page: "2" };
    values["/statistiques/pays/[page]"] = { page: "1" };
    values["/galerie/arbre/[id]"] = { id: tree };
    values["/profil/[id]"] = { id: owner.id };
    values["/marketplace/[id]"] = { id: product!.id };
    values["/boutique/[id]"] = { id: shop!.id };
    values["/dashboard/plantations/[id]"] = { id: tree };
    values["/dashboard/plantations/[id]/corriger"] = { id: correction };
    for (const route of userRoutes.filter((path) => path.startsWith("/dashboard/boutiques/["))) {
      values[route] = { id: shop!.id, productId: product!.id };
    }
    values["/admin/plantations/[id]"] = { id: correction };
    values["/admin/utilisateurs/[id]"] = { id: owner.id };
    values["/admin/contenus/actualites/[id]"] = { id: article!.id };
  });

  test.afterAll(async () => {
    await query("delete from public.articles where slug like $1", [`a11y-${tag}%`]);
    for (const account of [owner, admin].filter(Boolean)) {
      const mine = "select id from public.shops where owner_id = $1";
      await query(`delete from public.products where shop_id in (${mine})`, [account.id]);
      await query(`delete from public.shop_subscriptions where shop_id in (${mine})`, [account.id]);
      await query("delete from public.shops where owner_id = $1", [account.id]);
      await discard(account);
    }
  });

  const addressOf = (route: Route) => {
    const entry = routing.pathnames[route];
    const path = typeof entry === "string" ? entry : entry.fr;
    const filled = path.replace(/\[(\w+)\]/g, (_, name: string) => values[route]?.[name] ?? `manque-${name}`);
    return filled === "/" ? "/fr" : `/fr${filled}`;
  };

  async function check(page: Page, path: string, status: number) {
    await test.step(path, async () => {
      const response = await page.goto(path);
      expect.soft(response?.status(), path).toBe(status);
      // Les pages avec un captcha ne se taisent jamais tout à fait : l'attente est bornée.
      await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});
      await expect.soft(page.locator("h1"), `${path} : un seul titre de page`).toHaveCount(1);
      try {
        await expectSoundScreen(page);
      } catch (error) {
        // Toutes les pages sont vérifiées avant de rendre le verdict.
        expect.soft((error as Error).message, path).toBe("");
      }
    });
  }

  for (const [screen, viewport] of [
    ["téléphone", { width: 375, height: 812 }],
    ["ordinateur", { width: 1280, height: 800 }],
  ] as const) {
    test.describe(screen, () => {
      test.beforeEach(async ({ page }) => {
        await page.setViewportSize(viewport);
        await page.emulateMedia({ reducedMotion: "reduce" });
      });

      test("visiteur", async ({ page }) => {
        for (const route of visitorRoutes) await check(page, addressOf(route), 200);
        await check(page, "/fr/cette-page-n-existe-pas", 404);
      });

      test("personne connectée", async ({ page, context }) => {
        await context.addCookies(owner.cookies);
        for (const route of userRoutes) await check(page, addressOf(route), 200);
      });

      test("administration", async ({ page, context }) => {
        await context.addCookies(admin.cookies);
        for (const route of adminRoutes) await check(page, addressOf(route), 200);
      });
    });
  }
});
