/**
 * L'authentification de bout en bout : vrai build, vrai Supabase local, codes lus dans les e-mails
 * reçus par Mailpit. Seul le script de Turnstile est remplacé, pour ne pas dépendre de son iframe :
 * le serveur, lui, fait vérifier le jeton par Cloudflare avec les clés de test.
 */
import { randomInt, randomUUID } from "node:crypto";

import AxeBuilder from "@axe-core/playwright";
import { createClient } from "@supabase/supabase-js";
import { expect as baseExpect, test, type Page } from "@playwright/test";
import pg from "pg";

import { countMails, waitForMail } from "../helpers/mailpit";
import { messages } from "./helpers/pages";
import { localSupabase } from "./helpers/session";

// Un envoi enchaîne Turnstile, Supabase Auth puis le chargement de la page suivante, avec plusieurs
// tests en parallèle sur le même serveur : cinq secondes ne suffisent pas toujours.
const expect = baseExpect.configure({ timeout: 15_000 });

const { fr } = messages;
const t = fr.auth;
const supabase = localSupabase();

test.use({ locale: "fr-FR" });
test.skip(!supabase, "Supabase local requis : npm run db:start");

const PASSWORD = "Baobab2026";
const NEW_PASSWORD = "Fromager2027";

const turnstileStub = `
  (() => {
    const widgets = new Map();
    let count = 0;
    window.turnstile = {
      render(element, options) {
        const id = "widget-" + ++count;
        const marker = document.createElement("span");
        marker.dataset.testid = "turnstile";
        element.append(marker);
        widgets.set(id, marker);
        setTimeout(() => {
          options.callback("XXXX.DUMMY.TOKEN.XXXX");
          marker.dataset.ready = "true";
        }, 0);
        return id;
      },
      remove(id) {
        widgets.get(id)?.remove();
        widgets.delete(id);
      },
    };
  })();
`;

/** Adresses e-mail créées par le test en cours, à supprimer après lui. */
const addresses: string[] = [];

function newAddress(): string {
  const email = `e2e-${randomUUID()}@plantelemonde.test`;
  addresses.push(email);
  return email;
}

async function sql(text: string, values: unknown[]) {
  const client = new pg.Client({ connectionString: supabase!.dbUrl });
  await client.connect();
  try {
    return (await client.query(text, values)).rows;
  } finally {
    await client.end();
  }
}

async function createAccount({ confirmed = true } = {}): Promise<string> {
  const email = newAddress();
  const admin = createClient(supabase!.url, supabase!.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: confirmed,
    user_metadata: { first_name: "Awa", last_name: "Diatta" },
  });
  if (error) throw new Error(`Création du compte de test impossible : ${error.message}`);
  return email;
}

async function codeFor(email: string, mail = 1): Promise<string> {
  const { code, subject } = await waitForMail(email, mail);
  if (!code) throw new Error(`L'e-mail « ${subject} » ne porte aucun code`);
  return code;
}

test.beforeEach(async ({ context, page }) => {
  // Une adresse IP par test : les limites de débit par IP ne s'additionnent pas d'un test à l'autre.
  const ip = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
  await context.setExtraHTTPHeaders({ "x-vercel-forwarded-for": ip });
  await page.route("https://challenges.cloudflare.com/turnstile/v0/api.js**", (route) =>
    route.fulfill({ contentType: "application/javascript", body: turnstileStub }),
  );
});

test.afterEach(async () => {
  if (addresses.length === 0) return;
  await sql("delete from auth.users where email = any($1::text[])", [addresses.splice(0)]);
});

const submitButton = (page: Page) => page.locator("main form button[type=submit]");
const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });

/** Ouvre une page de formulaire et attend qu'elle réponde : le bouton est bloqué jusque-là. */
async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(submitButton(page)).toBeEnabled();
}

async function antiRobotReady(page: Page) {
  await expect(page.locator('[data-testid="turnstile"][data-ready]')).toBeAttached();
}

async function fillSignUp(page: Page, email: string) {
  await field(page, t.fields.lastName).fill("Diatta");
  await field(page, t.fields.firstName).fill("Awa");
  await field(page, t.fields.email).fill(email);
  await field(page, t.fields.password).fill(PASSWORD);
  await field(page, t.fields.confirmPassword).fill(PASSWORD);
  await antiRobotReady(page);
}

async function signUp(page: Page, email: string) {
  await open(page, "/fr/inscription");
  await fillSignUp(page, email);
  await submitButton(page).click();
  await expect(page).toHaveURL(/\/fr\/verification\?email=/);
  await expect(submitButton(page)).toBeEnabled();
}

async function enterCode(page: Page, code: string) {
  await expect(submitButton(page)).toBeEnabled();
  await field(page, t.fields.code).fill(code);
  await submitButton(page).click();
}

async function logIn(page: Page, email: string, password = PASSWORD) {
  await expect(submitButton(page)).toBeEnabled();
  await field(page, t.fields.email).fill(email);
  await field(page, t.fields.password).fill(password);
  await submitButton(page).click();
}

async function expectDashboard(page: Page) {
  await expect(page).toHaveURL(/\/fr\/dashboard$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(fr.pages.dashboard.title);
}

async function hasSession(page: Page): Promise<boolean> {
  return (await page.context().cookies()).some(({ name }) => /^sb-.+-auth-token/.test(name));
}

/** Ouvre l'endroit où la navigation parle du compte : le menu déroulant, ou le menu mobile. */
async function openAccountMenu(page: Page, width: number) {
  if (width >= 1024) {
    const menu = page.locator("header details[data-account-menu]");
    await menu.locator("summary").click();
    return menu;
  }
  const trigger = page.locator("header").getByRole("button", { name: fr.a11y.openMenu });
  const panel = page.getByRole("dialog", { name: fr.a11y.menu });
  // Le bouton ne répond qu'une fois la page hydratée.
  await expect(async () => {
    if (!(await panel.isVisible())) await trigger.click();
    await expect(panel).toBeVisible({ timeout: 1000 });
  }).toPass();
  return panel;
}

test.describe("inscription", () => {
  test("s'inscrire, saisir le code reçu par e-mail, arriver connecté dans son espace", async ({ page, viewport }) => {
    const email = newAddress();

    await signUp(page, email);
    expect(await hasSession(page)).toBe(false);
    await enterCode(page, await codeFor(email));

    await expectDashboard(page);
    expect(await hasSession(page)).toBe(true);
    expect(
      await sql(
        `select p.first_name, p.last_name, array_agg(r.role::text) as roles
           from auth.users u
           join public.profiles p on p.id = u.id
           join public.user_roles r on r.user_id = u.id
          where u.email = $1 group by 1, 2`,
        [email],
      ),
    ).toEqual([{ first_name: "Awa", last_name: "Diatta", roles: ["user"] }]);

    const menu = await openAccountMenu(page, viewport!.width);
    await expect(menu.getByText("Awa", { exact: true }).first()).toBeVisible();
    await expect(menu.getByRole("link", { name: t.account.dashboard })).toBeVisible();
  });

  test("un code faux est refusé, puis le bon passe", async ({ page }) => {
    const email = newAddress();
    await signUp(page, email);
    const code = await codeFor(email);

    await enterCode(page, code === "000000" ? "111111" : "000000");
    await expect(page.getByText(t.errors.INVALID_CODE)).toBeVisible();
    expect(await hasSession(page)).toBe(false);

    await enterCode(page, code);
    await expectDashboard(page);
  });

  test("une adresse qui a déjà un compte reçoit le même écran, avec la porte de la connexion", async ({ page }) => {
    const email = await createAccount();

    await signUp(page, email);

    await expect(page.getByText(t.verify.notReceived)).toBeVisible();
    expect(await countMails(email)).toBe(0);
    await page.locator("main").getByRole("link", { name: t.verify.logIn }).click();
    await expect(page).toHaveURL(/\/fr\/connexion$/);
  });

  test("deux appuis sur le bouton ne font qu'un envoi et qu'un compte", async ({ page }) => {
    const email = newAddress();
    let sent = 0;
    page.on("request", (request) => {
      if (request.method() === "POST" && request.headers()["next-action"]) sent += 1;
    });

    await open(page, "/fr/inscription");
    await fillSignUp(page, email);
    await submitButton(page).dblclick();

    await expect(page).toHaveURL(/\/fr\/verification\?email=/);
    expect(sent).toBe(1);
    expect(await sql("select count(*)::int as count from auth.users where email = $1", [email])).toEqual([{ count: 1 }]);
  });

  test("sans réseau, le message le dit et rien n'est perdu", async ({ page, context }) => {
    const email = newAddress();
    await open(page, "/fr/inscription");
    await fillSignUp(page, email);

    await context.setOffline(true);
    await submitButton(page).click();

    await expect(page.getByText(t.errors.network)).toBeVisible();
    await expect(field(page, t.fields.lastName)).toHaveValue("Diatta");
    await expect(field(page, t.fields.email)).toHaveValue(email);
    await expect(field(page, t.fields.password)).toHaveValue(PASSWORD);

    await context.setOffline(false);
    await antiRobotReady(page);
    await submitButton(page).click();
    await expect(page).toHaveURL(/\/fr\/verification\?email=/);
  });

  test("les erreurs de saisie s'affichent sous les champs, et le premier reçoit le focus", async ({ page }) => {
    await open(page, "/fr/inscription");
    await antiRobotReady(page);

    await submitButton(page).click();

    await expect(page.getByText(t.validation.required)).toHaveCount(5);
    await expect(field(page, t.fields.lastName)).toBeFocused();

    await fillSignUp(page, "pas-une-adresse");
    await field(page, t.fields.password).fill("court");
    await field(page, t.fields.confirmPassword).fill("autre");
    await submitButton(page).click();

    await expect(page.getByText(t.validation.emailInvalid)).toBeVisible();
    await expect(page.getByText(t.validation.passwordTooShort)).toBeVisible();
    await expect(page.getByText(t.validation.passwordMismatch)).toBeVisible();
    await expect(page).toHaveURL(/\/fr\/inscription$/);
  });

  test("le code peut être renvoyé, après une minute", async ({ page }) => {
    await page.clock.install();
    const email = newAddress();
    await signUp(page, email);
    await codeFor(email);

    const resend = page.getByRole("button", { name: new RegExp(`^${t.verify.resend}`) });
    await expect(resend).toBeDisabled();
    await page.clock.runFor(61_000);
    await expect(resend).toBeEnabled();
    await resend.click();

    await expect(page.getByText(t.verify.resent)).toBeVisible();
    await expect(resend).toBeDisabled();
    await enterCode(page, await codeFor(email, 2));
    await expectDashboard(page);
  });
});

test.describe("connexion", () => {
  test("se connecter, puis se déconnecter depuis le menu", async ({ page, viewport }) => {
    const email = await createAccount();

    await open(page, "/fr/connexion");
    await logIn(page, email);
    await expectDashboard(page);
    // Les jetons sont hors de portée des scripts de la page.
    expect(await page.evaluate(() => document.cookie)).not.toContain("auth-token");

    await page.evaluate(() => sessionStorage.setItem("brouillon", "un arbre"));
    const menu = await openAccountMenu(page, viewport!.width);
    await menu.getByRole("button", { name: t.account.logOut }).click();

    await expect(page).toHaveURL(/\/fr$/);
    expect(await hasSession(page)).toBe(false);
    expect(await page.evaluate(() => sessionStorage.getItem("brouillon"))).toBeNull();
    await page.goto("/fr/dashboard");
    await expect(page).toHaveURL(/\/fr\/connexion\?next=%2Ffr%2Fdashboard$/);
  });

  test("un mauvais mot de passe et une adresse inconnue reçoivent le même message", async ({ page }) => {
    const email = await createAccount();

    for (const [address, password] of [
      [email, "Mauvais2026"],
      [newAddress(), PASSWORD],
    ] as const) {
      await open(page, "/fr/connexion");
      await logIn(page, address, password);
      await expect(page.getByText(t.errors.INVALID_CREDENTIALS)).toBeVisible();
      expect(await hasSession(page)).toBe(false);
    }
  });

  test("un compte suspendu le lit, et n'obtient aucune session", async ({ page }) => {
    const email = await createAccount();
    await sql("update public.profiles p set status = 'suspended' from auth.users u where u.id = p.id and u.email = $1", [email]);

    await open(page, "/fr/connexion");
    await logIn(page, email);

    await expect(page.getByText(t.errors.ACCOUNT_SUSPENDED)).toBeVisible();
    await expect(page).toHaveURL(/\/fr\/connexion$/);
    expect(await hasSession(page)).toBe(false);
  });

  test("une adresse jamais confirmée mène à la saisie du code, qui ouvre la session", async ({ page }) => {
    const email = await createAccount({ confirmed: false });

    await open(page, "/fr/connexion");
    await logIn(page, email);

    await expect(page).toHaveURL(/\/fr\/verification\?email=/);
    expect(await hasSession(page)).toBe(false);
    await enterCode(page, await codeFor(email));
    await expectDashboard(page);
  });

  test("après plusieurs essais, la vérification anti-robot apparaît, puis la connexion aboutit", async ({ page }) => {
    const email = await createAccount();
    await open(page, "/fr/connexion");

    for (let attempt = 0; attempt < 3; attempt++) {
      const answered = page.waitForResponse((response) => Boolean(response.request().headers()["next-action"]));
      await logIn(page, email, "Mauvais2026");
      await answered;
      await expect(page.getByText(t.errors.INVALID_CREDENTIALS)).toBeVisible();
      await expect(page.getByRole("group", { name: t.captcha.label })).toHaveCount(0);
    }

    await logIn(page, email);
    await expect(page.getByText(t.errors.CAPTCHA_REQUIRED)).toBeVisible();
    await antiRobotReady(page);

    await logIn(page, email);
    await expectDashboard(page);
  });

  test("déjà connecté, la connexion et l'inscription mènent à l'espace personnel", async ({ page }) => {
    const email = await createAccount();
    await open(page, "/fr/connexion");
    await logIn(page, email);
    await expectDashboard(page);

    for (const path of ["/fr/connexion", "/fr/inscription"]) {
      await page.goto(path);
      await expectDashboard(page);
    }
  });
});

test.describe("destination après connexion", () => {
  test("un visiteur d'une page privée y revient une fois connecté", async ({ page }) => {
    const email = await createAccount();

    await page.goto("/fr/planter");
    await expect(page).toHaveURL(/\/fr\/connexion\?next=%2Ffr%2Fplanter$/);
    await logIn(page, email);

    await expect(page).toHaveURL(/\/fr\/planter$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(fr.pages.plant.title);
  });

  test("la destination survit à l'inscription et à la saisie du code", async ({ page }) => {
    const email = newAddress();

    await page.goto("/fr/planter");
    await page.locator("main").getByRole("link", { name: t.logIn.createAccount }).click();
    await expect(page).toHaveURL(/\/fr\/inscription\?next=%2Ffr%2Fplanter$/);
    await expect(submitButton(page)).toBeEnabled();
    await fillSignUp(page, email);
    await submitButton(page).click();

    await expect(page).toHaveURL(/\/fr\/verification\?.*next=%2Ffr%2Fplanter/);
    await enterCode(page, await codeFor(email));
    await expect(page).toHaveURL(/\/fr\/planter$/);
  });

  for (const next of ["https://evil.example", "//evil.example", "/\\evil.example"]) {
    test(`next=${next} n'est pas suivie`, async ({ page, baseURL }) => {
      const email = await createAccount();

      await open(page, `/fr/connexion?next=${encodeURIComponent(next)}`);
      await logIn(page, email);

      await expectDashboard(page);
      expect(new URL(page.url()).origin).toBe(baseURL);
    });
  }
});

test.describe("mot de passe oublié", () => {
  test("demander un code, choisir un nouveau mot de passe, se connecter avec", async ({ page }) => {
    const email = await createAccount();

    await open(page, "/fr/connexion");
    await page.locator("main").getByRole("link", { name: t.logIn.forgot }).click();
    await expect(page).toHaveURL(/\/fr\/mot-de-passe-oublie$/);
    await expect(submitButton(page)).toBeEnabled();
    await field(page, t.fields.email).fill(email);
    await antiRobotReady(page);
    await submitButton(page).click();

    await expect(page).toHaveURL(/\/fr\/reinitialiser-mot-de-passe\?email=/);
    const code = await codeFor(email);
    await expect(submitButton(page)).toBeEnabled();
    await field(page, t.fields.code).fill(code);
    await field(page, t.fields.newPassword).fill(NEW_PASSWORD);
    await field(page, t.fields.confirmPassword).fill(NEW_PASSWORD);
    await submitButton(page).click();

    await expect(page).toHaveURL(/\/fr\/connexion\?etat=mot-de-passe-change$/);
    await expect(page.getByText(t.logIn.passwordChanged)).toBeVisible();
    expect((await waitForMail(email, 2)).subject).toContain("Votre mot de passe PlanteleMonde a changé");

    await logIn(page, email);
    await expect(page.getByText(t.errors.INVALID_CREDENTIALS)).toBeVisible();
    await logIn(page, email, NEW_PASSWORD);
    await expectDashboard(page);
  });

  test("une adresse inconnue reçoit le même écran, et aucun e-mail", async ({ page }) => {
    const email = newAddress();

    await open(page, "/fr/mot-de-passe-oublie");
    await field(page, t.fields.email).fill(email);
    await antiRobotReady(page);
    await submitButton(page).click();

    await expect(page).toHaveURL(/\/fr\/reinitialiser-mot-de-passe\?email=/);
    expect(await countMails(email)).toBe(0);
  });

  test("un mauvais code ne change pas le mot de passe", async ({ page }) => {
    const email = await createAccount();
    await open(page, "/fr/mot-de-passe-oublie");
    await field(page, t.fields.email).fill(email);
    await antiRobotReady(page);
    await submitButton(page).click();
    await expect(page).toHaveURL(/\/fr\/reinitialiser-mot-de-passe\?email=/);
    const code = await codeFor(email);

    await expect(submitButton(page)).toBeEnabled();
    await field(page, t.fields.code).fill(code === "000000" ? "111111" : "000000");
    await field(page, t.fields.newPassword).fill(NEW_PASSWORD);
    await field(page, t.fields.confirmPassword).fill(NEW_PASSWORD);
    await submitButton(page).click();

    await expect(page.getByText(t.errors.INVALID_CODE)).toBeVisible();
    await open(page, "/fr/connexion");
    await logIn(page, email);
    await expectDashboard(page);
  });
});

test.describe("rien ne fuit vers le navigateur", () => {
  test("ni clé, ni secret, ni jeton dans les réponses d'un parcours complet", async ({ page, baseURL }) => {
    const bodies: Promise<{ url: string; body: string }>[] = [];
    page.on("response", (response) => {
      const url = response.url();
      if (!url.startsWith(baseURL!) || response.status() >= 300) return;
      // Une réponse coupée par une navigation n'a plus de corps à lire.
      bodies.push(response.text().then((body) => ({ url, body }), () => ({ url, body: "" })));
    });

    const email = await createAccount();
    await open(page, "/fr/connexion");
    await logIn(page, email, "Mauvais2026");
    await expect(page.getByText(t.errors.INVALID_CREDENTIALS)).toBeVisible();
    await logIn(page, email);
    await expectDashboard(page);
    await page.waitForLoadState("networkidle");

    const received = await Promise.all(bodies);
    expect(received.length).toBeGreaterThan(5);

    const tokens = (await page.context().cookies())
      .filter(({ name }) => /^sb-.+-auth-token/.test(name))
      .map(({ value }) => value);
    expect(tokens.length).toBeGreaterThan(0);

    const secrets = {
      "clé Service Role": supabase!.serviceRoleKey,
      "secret Turnstile": "1x0000000000000000000000000000000AA",
      "sel des empreintes": "sel-des-tests-end-to-end",
      "adresse de la base": supabase!.dbUrl,
      "nom du jeton de renouvellement": "refresh_token",
      "cookie de session": tokens[0]!.slice(0, 120),
      "mot de passe saisi": "Mauvais2026",
    };
    for (const [what, secret] of Object.entries(secrets)) {
      const found = received.filter(({ body }) => body.includes(secret)).map(({ url }) => url);
      expect(found, what).toEqual([]);
    }
  });
});

const screens = [
  "/fr/connexion",
  "/fr/inscription",
  "/fr/verification?email=awa%40exemple.sn",
  "/fr/mot-de-passe-oublie",
  "/fr/reinitialiser-mot-de-passe?email=awa%40exemple.sn",
];

test.describe("confort", () => {
  for (const path of screens) {
    test(`${path} : chaque appui fait au moins 52 px de haut`, async ({ page }) => {
      await open(page, path);

      const small = await page.locator("main").evaluate((main) =>
        [...main.querySelectorAll<HTMLElement>("a, button, input")]
          .filter((element) => element.offsetParent !== null)
          .map((element) => ({ text: element.ariaLabel ?? (element.textContent || element.getAttribute("name")), height: Math.round(element.getBoundingClientRect().height) }))
          .filter(({ height }) => height < 52),
      );
      expect(small).toEqual([]);
    });

    test(`${path} : tient dans l'écran et ne présente aucune violation axe`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await open(page, path);

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);

      const { violations } = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(violations.map(({ id, help, nodes }) => ({ id, help, targets: nodes.map(({ target }) => target) }))).toEqual([]);
    });
  }

  test("aucune violation axe avec les erreurs affichées", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page, "/fr/inscription");
    await antiRobotReady(page);
    await submitButton(page).click();
    await expect(page.getByText(t.validation.required)).toHaveCount(5);

    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(violations.map(({ id, help, nodes }) => ({ id, help, targets: nodes.map(({ target }) => target) }))).toEqual([]);
  });
});
