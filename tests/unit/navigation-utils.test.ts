import { describe, expect, it } from "vitest";

import { features } from "@/constants/features";
import { mainNavigation, secondaryNavigation } from "@/constants/navigation";
import { isActivePath, visibleEntries } from "@/lib/utils/navigation";

describe("visibleEntries", () => {
  const entries = [{ key: "plant" }, { key: "marketplace", feature: "marketplace" }] as const;

  it("garde une entrée sans fonctionnalité associée", () => {
    expect(visibleEntries(entries, { marketplace: false, social: false, messaging: false }).map(({ key }) => key)).toEqual(["plant"]);
  });

  it("garde une entrée dont la fonctionnalité est allumée", () => {
    expect(visibleEntries(entries, { marketplace: true, social: false, messaging: false }).map(({ key }) => key)).toEqual(["plant", "marketplace"]);
  });

  it("lit par défaut les indicateurs du projet, où la Marketplace est éteinte", () => {
    expect(features.marketplace).toBe(false);
    for (const list of [mainNavigation, secondaryNavigation]) {
      expect(visibleEntries(list).map(({ key }) => key)).not.toContain("marketplace");
    }
  });

  it("la Marketplace est déjà déclarée dans les deux menus, prête à apparaître", () => {
    for (const list of [mainNavigation, secondaryNavigation]) {
      expect(visibleEntries(list, { marketplace: true, social: false, messaging: false }).map(({ key }) => key)).toContain("marketplace");
    }
  });
});

describe("isActivePath", () => {
  it.each([
    ["/", "/", true],
    ["/carte", "/", false],
    ["/carte", "/carte", true],
    ["/carte/diannah", "/carte", true],
    ["/cartes", "/carte", false],
    ["/galerie", "/carte", false],
    ["/", "/carte", false],
  ])("sur %s, l'entrée %s est active : %s", (pathname, href, expected) => {
    expect(isActivePath(pathname, href)).toBe(expected);
  });
});
