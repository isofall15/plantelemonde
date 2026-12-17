import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { openStyleguide } from "./helpers/styleguide";

async function axeViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();

  // Résumé lisible dans le rapport d'échec.
  return violations.map((violation) => ({
    rule: violation.id,
    help: violation.help,
    elements: violation.nodes.map((node) => node.html),
  }));
}

/** Valeurs attendues selon la largeur de la fenêtre : mobile, puis ≥ 768 px, puis ≥ 1024 px. */
function byWidth<T>(page: Page, mobile: T, tablet: T, desktop: T): T {
  const width = page.viewportSize()?.width ?? 0;
  if (width >= 1024) return desktop;
  return width >= 768 ? tablet : mobile;
}

test.beforeEach(async ({ page }) => {
  await openStyleguide(page);
});

test.describe("accessibilité (axe)", () => {
  test("aucune violation sur la page", async ({ page }) => {
    expect(await axeViolations(page)).toEqual([]);
  });

  test("aucune violation avec la modale ouverte", async ({ page }) => {
    await page.getByRole("button", { name: "Ouvrir la modale" }).click();
    await expect(page.getByRole("dialog", { name: "Confirmer la plantation" })).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);
  });

  test("aucune violation avec le message flottant affiché", async ({ page }) => {
    await page.getByRole("button", { name: "Afficher le message" }).click();
    await expect(page.getByText("Votre arbre a bien été enregistré.")).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);
  });
});

test.describe("charte graphique", () => {
  test("la page est exclue de l'indexation", async ({ page }) => {
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  });

  test("l'échelle typographique suit la largeur de l'écran", async ({ page }) => {
    const expected = {
      h1: byWidth(page, "32px", "48px", "56px"),
      h2: byWidth(page, "26px", "32px", "36px"),
      h3: byWidth(page, "22px", "24px", "28px"),
      body: byWidth(page, "16px", "18px", "18px"),
      button: "16px",
      caption: "14px",
    };

    for (const [name, size] of Object.entries(expected)) {
      await expect(page.getByTestId(`type-${name}`), name).toHaveCSS("font-size", size);
    }
  });

  test("les graisses suivent l'échelle", async ({ page }) => {
    const expected = { h1: "700", h2: "600", h3: "600", body: "400", button: "600", caption: "400" };

    for (const [name, weight] of Object.entries(expected)) {
      await expect(page.getByTestId(`type-${name}`), name).toHaveCSS("font-weight", weight);
    }
  });

  test("les cinq rayons ont les valeurs prévues", async ({ page }) => {
    for (const [name, radius] of Object.entries({ sm: "8px", md: "12px", lg: "16px", xl: "24px" })) {
      await expect(page.getByTestId(`radius-${name}`), name).toHaveCSS("border-radius", radius);
    }

    const full = await page
      .getByTestId("radius-full")
      .evaluate((element) => Number.parseFloat(getComputedStyle(element).borderRadius));
    expect(full).toBeGreaterThanOrEqual(48);
  });

  test("le conteneur et les sections suivent la grille", async ({ page }) => {
    const main = page.locator("main");
    await expect(main).toHaveCSS("max-width", "1200px");
    await expect(main).toHaveCSS("padding-left", byWidth(page, "16px", "24px", "32px"));
    await expect(main).toHaveCSS("padding-right", byWidth(page, "16px", "24px", "32px"));
    await expect(main).toHaveCSS("padding-top", byWidth(page, "48px", "48px", "80px"));
    await expect(main).toHaveCSS("padding-bottom", byWidth(page, "48px", "48px", "80px"));
  });

  test("les champs de saisie ont le contour foncé, visible en plein soleil", async ({ page }) => {
    for (const control of ["input:enabled", "select:enabled", "textarea:enabled"]) {
      await expect(page.locator("main").locator(control).first(), control).toHaveCSS(
        "border-top-color",
        "rgb(107, 154, 127)",
      );
    }
  });

  test("la page ne déborde pas horizontalement", async ({ page }) => {
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("Poppins est servie par l'application, sans appel extérieur", async ({ page, baseURL }) => {
    const origins = new Set<string>();
    page.on("request", (request) => origins.add(new URL(request.url()).origin));
    await page.reload();
    await page.evaluate(async () => {
      await document.fonts.ready;
    });

    await expect(page.locator("body")).toHaveCSS("font-family", /Poppins/);
    const loaded = await page.evaluate(() =>
      [...document.fonts].some((font) => font.family.includes("Poppins") && font.status === "loaded"),
    );
    expect(loaded).toBe(true);
    expect([...origins]).toEqual([new URL(baseURL ?? "").origin]);
  });
});

test.describe("interactions", () => {
  test("chaque bouton et chaque champ offre une zone tactile d'au moins 48 px", async ({ page }) => {
    const tooSmall = await page
      .locator("main")
      .locator("button, input, select, textarea, a.inline-flex")
      .evaluateAll((elements) =>
        elements
          .map((element) => {
            const { width, height } = element.getBoundingClientRect();
            return { html: element.outerHTML.slice(0, 160), width, height };
          })
          .filter(({ width, height }) => Math.round(width) < 48 || Math.round(height) < 48),
      );

    expect(tooSmall).toEqual([]);
  });

  test("l'anneau de focus clavier fait 3 px, en primary, à 2 px de l'élément", async ({ page }) => {
    const tagsSeen = new Set<string>();

    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press("Tab");
      const focused = page.locator(":focus");
      tagsSeen.add(await focused.evaluate((element) => element.tagName));
      await expect(focused).toHaveCSS("outline-style", "solid");
      await expect(focused).toHaveCSS("outline-width", "3px");
      await expect(focused).toHaveCSS("outline-color", "rgb(26, 122, 74)");
      await expect(focused).toHaveCSS("outline-offset", "2px");
    }

    expect([...tagsSeen]).toEqual(expect.arrayContaining(["A", "BUTTON"]));
  });

  test("le bouton principal fonce au survol, seulement si l'appareil sait survoler", async ({ page }) => {
    const canHover = await page.evaluate(() => matchMedia("(hover: hover)").matches);
    const button = page.getByRole("button", { name: "Planter un arbre" });
    await expect(button).toHaveCSS("background-color", "rgb(26, 122, 74)");

    await button.hover();
    // Sur un écran tactile, pas d'état de survol qui resterait collé après un appui.
    await expect(button).toHaveCSS(
      "background-color",
      canHover ? "rgb(20, 97, 59)" : "rgb(26, 122, 74)",
    );
  });

  test("les liens sont soulignés au repos", async ({ page }) => {
    const link = page.getByRole("link", { name: "voici un lien, souligné au repos" });
    await expect(link).toHaveCSS("text-decoration-line", "underline");
    await expect(link).toHaveCSS("color", "rgb(26, 122, 74)");
  });

  test("l'espace sous un champ est le même avec aide, avec erreur ou sans rien", async ({ page }) => {
    const gaps = await page.locator("#forms-title").evaluate((title) => {
      const fields = [...(title.closest("section")?.querySelectorAll("form > div") ?? [])];
      return fields.slice(1).map((field, index) => {
        const children = [...(fields[index]?.children ?? [])];
        const bottom = Math.max(
          ...children
            .map((child) => child.getBoundingClientRect())
            .filter((box) => box.height > 0)
            .map((box) => box.bottom),
        );
        return Math.round(field.getBoundingClientRect().top - bottom);
      });
    });

    expect(gaps).toEqual([16, 16, 16, 16]);
  });

  test("la modale a des angles de 24 px, se ferme avec Échap et rend le focus", async ({ page }) => {
    const trigger = page.getByRole("button", { name: "Ouvrir la modale" });
    await trigger.click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toHaveCSS("border-radius", "24px");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });
});
