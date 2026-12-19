// En CI, une page qui ne se taisait jamais a fait échouer le simple relevé des mesures, et avec lui
// toute la tâche des budgets.
import { describe, expect, it, vi } from "vitest";

import { waitForQuiet } from "../../performance/helpers/quiet";

const timeout = Object.assign(new Error("Timeout 30000ms exceeded."), { name: "TimeoutError" });
const page = (outcome?: Error) => ({
  waitForLoadState: vi.fn(() => (outcome ? Promise.reject(outcome) : Promise.resolve())),
});

describe("l'attente du calme réseau", () => {
  it("dit que la page s'est tue", async () => {
    const quiet = page();

    await expect(waitForQuiet(quiet, { required: true, timeoutMs: 90_000 })).resolves.toBe(true);
    expect(quiet.waitForLoadState).toHaveBeenCalledWith("networkidle", { timeout: 90_000 });
  });

  it("fait échouer un budget quand la page ne se tait jamais", async () => {
    await expect(waitForQuiet(page(timeout), { required: true, timeoutMs: 90_000 })).rejects.toBe(timeout);
  });

  it("laisse un relevé continuer quand la page ne se tait jamais", async () => {
    await expect(waitForQuiet(page(timeout), { required: false, timeoutMs: 30_000 })).resolves.toBe(false);
  });

  it("ne masque pas une autre erreur", async () => {
    const closed = new Error("Target page, context or browser has been closed");

    await expect(waitForQuiet(page(closed), { required: false, timeoutMs: 30_000 })).rejects.toBe(closed);
  });
});
