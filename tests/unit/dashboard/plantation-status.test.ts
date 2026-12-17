// Ce que la personne peut faire de son arbre selon son état.
import { describe, expect, it } from "vitest";

import { canDelete, canRevise, displayStatus } from "@/lib/utils/plantation-status";

const asked = "2026-12-10T09:00:00Z";

describe.each([
  { status: "pending", asked: null, shown: "pending", revise: false, remove: true },
  { status: "pending", asked, shown: "pending", revise: false, remove: true },
  { status: "approved", asked: null, shown: "approved", revise: false, remove: false },
  { status: "approved", asked, shown: "approved", revise: false, remove: false },
  { status: "rejected", asked: null, shown: "rejected", revise: true, remove: true },
  { status: "rejected", asked, shown: "correction", revise: true, remove: true },
  { status: "flagged", asked: null, shown: "flagged", revise: false, remove: true },
  { status: "flagged", asked, shown: "flagged", revise: true, remove: true },
] as const)("$status, correction demandée : $asked", ({ status, asked: at, shown, revise, remove }) => {
  const state = { status, correction_requested_at: at };

  it(`se lit « ${shown} »`, () => {
    expect(displayStatus(state)).toBe(shown);
  });

  it(revise ? "se corrige" : "ne se corrige pas", () => {
    expect(canRevise(state)).toBe(revise);
  });

  it(remove ? "se supprime" : "ne se supprime pas", () => {
    expect(canDelete(state)).toBe(remove);
  });
});
