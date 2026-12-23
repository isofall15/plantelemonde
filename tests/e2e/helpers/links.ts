import { test, type APIRequestContext, type Page } from "@playwright/test";

const numberedPage = /\/(?:galerie|gallery)\/page\/\d+$/;

/**
 * La galerie et chacune de ses pages numérotées sont relues chacune à son heure, une fois par
 * minute. En ligne, une décision de modération les fait relire ensemble ; les essais, eux, écrivent
 * les arbres directement en base, et l'une peut alors citer une page que l'autre ne connaît pas
 * encore, ou plus. Un tel lien n'est mort que s'il le reste une fois les pages relues : il répond,
 * ou la page d'origine cesse de l'afficher. Aucun autre lien n'a droit à cette seconde chance.
 */
export async function answersOnceReread(
  { page, request }: { page: Page; request: APIRequestContext },
  source: string,
  href: string,
  // Les pages et leurs données ont chacune leur minute : il peut falloir trois relectures.
  { timeout = 200_000, interval = 5_000 } = {},
): Promise<boolean> {
  if (!numberedPage.test(href)) return false;
  test.info().setTimeout(test.info().timeout + timeout);
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    await page.waitForTimeout(interval);
    // La demande de la page d'origine, comme celle du lien, déclenche leur relecture.
    await page.goto(source);
    const shown = await page
      .locator("a[href]")
      .evaluateAll((links) => (links as HTMLAnchorElement[]).map((link) => link.href));
    if (!shown.includes(href) || (await request.get(href)).status() < 400) return true;
  }
  return false;
}
