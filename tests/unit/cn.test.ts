import { describe, expect, it } from "vitest";

import { cn } from "@/lib/utils/cn";

describe("cn", () => {
  it.each(["text-h1", "text-h2", "text-h3", "text-body", "text-button", "text-caption"])(
    "conserve %s à côté d'une couleur de texte",
    (size) => {
      expect(cn(size, "text-dark")).toBe(`${size} text-dark`);
    },
  );

  it("ne garde que la dernière taille de texte", () => {
    expect(cn("text-h1", "text-h2")).toBe("text-h2");
  });

  it("ne garde que la dernière couleur de texte", () => {
    expect(cn("text-dark", "text-primary")).toBe("text-primary");
  });

  it("ne garde que la dernière ombre", () => {
    expect(cn("shadow-card", "shadow-modal")).toBe("shadow-modal");
  });

  it("ignore les valeurs fausses", () => {
    expect(cn("p-4", false, undefined, null, "p-6")).toBe("p-6");
  });
});
