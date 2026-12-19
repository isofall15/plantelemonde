// Ce que les deux volets de la suite de fumée partagent.
import { test as base, expect, type Page } from "@playwright/test";

/** Le champ caché que le widget de Cloudflare pose dans le formulaire, et remplit du jeton. */
export const turnstileResponse = (page: Page) => page.locator('input[name="cf-turnstile-response"]');

/**
 * Les préproductions Vercel sont protégées : le secret d'automatisation
 * (Project Settings > Deployment Protection) pose un cookie, une fois, sur ce seul site.
 */
export const test = base.extend<{ passProtection: void }>({
  passProtection: [
    async ({ context, request }, use) => {
      const secret = process.env.SMOKE_VERCEL_BYPASS;
      if (secret) {
        const headers = { "x-vercel-protection-bypass": secret, "x-vercel-set-bypass-cookie": "true" };
        for (const client of [context.request, request]) expect((await client.get("/fr", { headers })).status()).toBe(200);
      }
      await use();
    },
    { auto: true },
  ],
});

export { expect };

/** Le site de production : on n'y crée ni compte ni arbre d'essai. */
export const isProduction = (address: string) => /(^|\.)plantelemonde\.com$/.test(new URL(address).hostname);
