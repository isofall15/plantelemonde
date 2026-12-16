import { expect, type Page } from "@playwright/test";

/**
 * Ouvre /styleguide avec une voix française simulée : sans elle, l'affichage de SpeakButton
 * dépendrait des voix installées sur la machine qui exécute les tests.
 */
export async function openStyleguide(page: Page) {
  await page.addInitScript(() => {
    const voice = { lang: "fr-FR", localService: true, default: true, voiceURI: "test", name: "Test" };
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: Object.assign(new EventTarget(), {
        getVoices: () => [voice],
        speak: () => {},
        cancel: () => {},
      }),
    });
  });

  const response = await page.goto("/fr/styleguide");
  expect(response?.status()).toBe(200);

  // Le bouton d'écoute n'existe qu'après l'hydratation : il signale que la page est prête.
  await expect(page.getByRole("button", { name: "Écouter" })).toBeVisible();
  await expect(page.getByText("Cette adresse e-mail est incomplète.")).toBeVisible();
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}
