import { createHash } from "node:crypto";

import { expect, test } from "@playwright/test";

import { DATA_SAVER_BOOT_HASH } from "../../src/lib/utils/data-saver";

import { openHydrated } from "./helpers/i18n";
import { messages } from "./helpers/pages";
import { useSession } from "./helpers/session";

const { fr } = messages;

test.use({ locale: "fr-FR" });

test.describe("en-têtes de sécurité", () => {
  test("la page d'accueil les porte tous", async ({ request }) => {
    const response = await request.get("/fr");
    expect(response.status()).toBe(200);

    const headers = response.headers();
    expect(headers).toMatchObject({
      "strict-transport-security": "max-age=63072000; includeSubDomains",
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "referrer-policy": "strict-origin-when-cross-origin",
      "cross-origin-opener-policy": "same-origin",
    });
    expect(headers["permissions-policy"]).toContain("geolocation=(self)");
    expect(headers["permissions-policy"]).toContain("camera=(self)");

    const csp = headers["content-security-policy"];
    for (const directive of [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com",
      "frame-src https://challenges.cloudflare.com",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ]) {
      expect(csp).toContain(directive);
    }
    expect(csp).not.toContain("unsafe-eval");
  });

  test("une page publique n'est pas interdite aux moteurs de recherche", async ({ request }) => {
    expect((await request.get("/fr")).headers()["x-robots-tag"]).toBeUndefined();
  });

  for (const path of ["/fr/dashboard", "/en/dashboard", "/fr/admin", "/dashboard", "/api/inconnue"]) {
    test(`${path} porte X-Robots-Tag: noindex, nofollow`, async ({ request }) => {
      const response = await request.get(path, { maxRedirects: 0 });

      expect(response.headers()["x-robots-tag"]).toBe("noindex, nofollow");
    });
  }

  test("une réponse d'API n'autorise aucun contenu actif", async ({ request }) => {
    const response = await request.get("/api/inconnue");

    expect(response.headers()["content-security-policy"]).toBe("default-src 'none'; frame-ancestors 'none'");
  });
});

test.describe("visiteur", () => {
  for (const [path, destination] of [
    ["/fr/dashboard", "/fr/connexion?next=%2Ffr%2Fdashboard"],
    ["/fr/dashboard/plantations?tri=date", "/fr/connexion?next=%2Ffr%2Fdashboard%2Fplantations%3Ftri%3Ddate"],
    ["/en/admin", "/en/login?next=%2Fen%2Fadmin"],
    ["/fr/planter", "/fr/connexion?next=%2Ffr%2Fplanter"],
    ["/en/plant", "/en/login?next=%2Fen%2Fplant"],
  ] as const) {
    test(`sur ${path}, arrive à ${destination}`, async ({ page }) => {
      await page.goto(path);

      const { pathname, search } = new URL(page.url());
      expect(pathname + search).toBe(destination);
    });
  }

  test("le lien « Planter » de la navigation mène à la connexion, sans rechargement", async ({ page, viewport }) => {
    await openHydrated(page, "/fr");

    // Le lien est dans la barre du bas, dans le menu ou dans l'en-tête, selon la place.
    if (viewport!.width < 768) {
      const bottomNav = page.getByRole("navigation", { name: fr.a11y.quickNavigation });
      await bottomNav.getByRole("link", { name: fr.nav.plantShort }).click();
    } else if (viewport!.width < 1024) {
      await page.locator("header").getByRole("button", { name: fr.a11y.openMenu }).click();
      await page.getByRole("dialog").getByRole("link", { name: fr.nav.plant }).click();
    } else {
      const nav = page.locator("header").getByRole("navigation", { name: fr.a11y.mainNavigation });
      await nav.getByRole("link", { name: fr.nav.plant }).click();
    }

    await expect(page).toHaveURL(/\/fr\/connexion\?next=%2Ffr%2Fplanter/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(fr.pages.login.title);
  });
});

test.describe("personne connectée", () => {
  useSession("user");

  test("ouvre son espace, sous une CSP à nonce qui ne bloque aucun de ses scripts", async ({ page }) => {
    const violations: string[] = [];
    page.on("console", (message) => {
      if (/content security policy/i.test(message.text())) violations.push(message.text());
    });

    const response = await page.goto("/fr/dashboard");
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(fr.pages.dashboard.title);

    const csp = response!.headers()["content-security-policy"]!;
    const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
    expect(nonce).toBeTruthy();
    expect(csp).toContain("'strict-dynamic'");
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);

    // Tout script porte le nonce, sauf un : celui de l'économie de données, constant, que la politique
    // autorise par son empreinte (D-084). Il est reconnu à son contenu exact, et lui seul.
    expect(csp).toContain(`'${DATA_SAVER_BOOT_HASH}'`);
    const html = await response!.text();
    const scripts = [...html.matchAll(/(<script\b[^>]*>)([\s\S]*?)<\/script>/g)];
    expect(scripts.length).toBeGreaterThan(0);
    const hashOf = (body: string) => `sha256-${createHash("sha256").update(body).digest("base64")}`;
    const refused = scripts.filter(([, tag, body]) => !tag!.includes(`nonce="${nonce}"`) && hashOf(body!) !== DATA_SAVER_BOOT_HASH);
    expect(refused.map(([, tag, body]) => `${tag}${body!.slice(0, 80)}`)).toEqual([]);

    // Le lien de langue ne reçoit la requête qu'une fois la page hydratée : les scripts tournent.
    await openHydrated(page, "/fr/dashboard");
    expect(violations).toEqual([]);
  });

  test("reçoit un nonce différent à chaque requête", async ({ page }) => {
    const first = (await page.goto("/fr/dashboard"))!.headers()["content-security-policy"];
    const second = (await page.reload())!.headers()["content-security-policy"];

    expect(second).not.toBe(first);
  });

  for (const path of ["/fr/admin", "/en/admin"]) {
    test(`sans rôle de modération, ${path} est introuvable`, async ({ page }) => {
      const response = await page.goto(path);

      expect(response?.status()).toBe(404);
    });
  }
});

test.describe("modération", () => {
  useSession("moderator");

  test("ouvre l'administration", async ({ page }) => {
    const response = await page.goto("/fr/admin");

    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(fr.pages.admin.title);
  });
});
