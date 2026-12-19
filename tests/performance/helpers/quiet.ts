// Attente du calme réseau. Une page peut ne jamais se taire (un module tiers qui réessaie sans fin) :
// un budget doit alors échouer, un simple relevé doit continuer et le dire.
type Waitable = {
  waitForLoadState(state: "networkidle", options: { timeout: number }): Promise<unknown>;
};

/** Vrai si la page s'est tue dans le délai. Sans `required`, un délai dépassé donne faux. */
export async function waitForQuiet(
  page: Waitable,
  { required, timeoutMs }: { required: boolean; timeoutMs: number },
): Promise<boolean> {
  try {
    await page.waitForLoadState("networkidle", { timeout: timeoutMs });
    return true;
  } catch (error) {
    if (required || !(error instanceof Error) || error.name !== "TimeoutError") throw error;
    return false;
  }
}
