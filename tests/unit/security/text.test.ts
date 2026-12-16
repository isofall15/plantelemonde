// @vitest-environment node
// Fonctions pures : nettoyage des textes, redirections sûres, contrôle d'origine, erreurs.
import { describe, expect, it } from "vitest";

import { AppError, errorStatus, toPublicError } from "@/lib/security/errors";
import { isSameOrigin } from "@/lib/security/origin";
import { safeRedirectPath } from "@/lib/security/safe-redirect";
import { sanitizeText } from "@/lib/security/sanitize";

describe("safeRedirectPath", () => {
  it.each([
    "/",
    "/fr/dashboard",
    "/en/plant",
    "/fr/carte?pays=SN&espece=baobab",
    "/fr/a-propos#equipe",
    "/fr/profil/%C3%A9",
    "/fr/recherche?q=a%5Cb",
  ])("accepte %s", (value) => {
    expect(safeRedirectPath(value)).toBe(value);
  });

  it.each([
    "//evil.com",
    "//evil.com/fr",
    "https://evil.com",
    "https://evil.com/fr/dashboard",
    "http://evil.com",
    "/\\evil.com",
    "/\\/evil.com",
    "\\/evil.com",
    "/fr\\..\\evil",
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    "data:text/html,x",
    "/%2F%2Fevil.com",
    "/%2f/evil.com",
    "/%5Cevil.com",
    "/%5cevil.com",
    "/%09/evil.com",
    "/\t/evil.com",
    "/\n/evil.com",
    "/..//evil.com",
    "/%2e%2e//evil.com",
    "/fr/%",
    "fr/dashboard",
    " /fr/dashboard",
    "",
    "/api/plantations",
    "/API/plantations",
    "/api",
    "/fr/../api/x",
  ])("refuse %j", (value) => {
    expect(safeRedirectPath(value, "/repli")).toBe("/repli");
  });

  it.each([undefined, null, 42, ["/fr"], { path: "/fr" }])("refuse ce qui n'est pas un texte : %j", (value) => {
    expect(safeRedirectPath(value)).toBe("/");
  });

  it("refuse une destination démesurée", () => {
    expect(safeRedirectPath(`/${"a".repeat(3000)}`)).toBe("/");
  });

  it("rend le chemin résolu", () => {
    expect(safeRedirectPath("/fr/./carte/../galerie")).toBe("/fr/galerie");
  });
});

describe("isSameOrigin", () => {
  const check = (headers: Record<string, string>) => isSameOrigin(new Headers(headers));

  it.each([
    { origin: "https://www.plantelemonde.com", host: "www.plantelemonde.com" },
    { origin: "http://localhost:3000", host: "localhost:3000" },
    { origin: "https://www.plantelemonde.com", host: "WWW.PlanteleMonde.com" },
    { origin: "https://www.plantelemonde.com", host: "www.plantelemonde.com", "sec-fetch-site": "same-origin" },
  ] as Record<string, string>[])("accepte %j", (headers) => {
    expect(check(headers)).toBe(true);
  });

  it.each([
    { origin: "https://evil.com", host: "www.plantelemonde.com" },
    { origin: "https://plantelemonde.com.evil.com", host: "plantelemonde.com" },
    { origin: "https://autre.plantelemonde.com", host: "www.plantelemonde.com" },
    { origin: "http://localhost:4000", host: "localhost:3000" },
    { origin: "null", host: "www.plantelemonde.com" },
    { origin: "pas une url", host: "www.plantelemonde.com" },
    { origin: "ftp://www.plantelemonde.com", host: "www.plantelemonde.com" },
    { host: "www.plantelemonde.com" },
    { origin: "https://www.plantelemonde.com" },
    {},
    { origin: "https://www.plantelemonde.com", host: "www.plantelemonde.com", "sec-fetch-site": "cross-site" },
    { origin: "https://www.plantelemonde.com", host: "www.plantelemonde.com", "sec-fetch-site": "same-site" },
  ] as Record<string, string>[])("refuse %j", (headers) => {
    expect(check(headers)).toBe(false);
  });
});

describe("sanitizeText", () => {
  it.each([
    ["espaces en trop", "  Un   baobab  ", "Un baobab"],
    ["retours à la ligne, sur une ligne", "Un\nbaobab\r\nà Diannah", "Un baobab à Diannah"],
    ["tabulation", "Un\tbaobab", "Un baobab"],
    ["caractères de contrôle", "Bao\u0000ba\u0007b\u009F", "Baobab"],
    ["espace de largeur nulle", "Bao\u200Bbab", "Baobab"],
    ["inversion du sens de lecture", "photo\u202Egpj.exe", "photogpj.exe"],
    ["BOM", "\uFEFFBaobab", "Baobab"],
    ["moitié de paire isolée", "Bao\uD83Dbab", "Baobab"],
    ["accent décomposé", "Ce\u0301dre", "Cédre"],
  ])("%s", (_name, input, expected) => {
    expect(sanitizeText(input)).toBe(expected);
  });

  it.each([
    ["l'arabe", "شجرة"],
    ["un liant sans chasse, utile en persan", "می\u200Cشود"],
    ["un emoji composé", "👩\u200D🌾"],
  ])("garde %s", (_name, input) => {
    expect(sanitizeText(input)).toBe(input);
  });

  it("garde le texte tel quel : l'échappement est l'affaire de React", () => {
    expect(sanitizeText("<b>2 < 3</b> & co")).toBe("<b>2 < 3</b> & co");
  });

  it("en plusieurs lignes, garde les paragraphes sans les laisser s'étirer", () => {
    expect(sanitizeText("  Premier   \r\n\r\n\r\n\r\nSecond\u2028Troisième  \n", { multiline: true })).toBe(
      "Premier\n\nSecond\nTroisième",
    );
  });
});

describe("AppError", () => {
  it.each(Object.entries(errorStatus))("%s répond %i", (code, status) => {
    expect(new AppError(code as keyof typeof errorStatus).status).toBe(status);
  });

  it("ne dit au navigateur que le code", () => {
    const error = new AppError("INTERNAL", { message: "table profiles absente", cause: new Error("détail") });
    expect(toPublicError(error)).toEqual({ code: "INTERNAL" });
  });

  it("ajoute les champs en défaut et le délai d'attente, quand il y en a", () => {
    expect(toPublicError(new AppError("VALIDATION_FAILED", { fields: ["body.ville"] }))).toEqual({
      code: "VALIDATION_FAILED",
      fields: ["body.ville"],
    });
    expect(toPublicError(new AppError("RATE_LIMITED", { retryAfterSeconds: 0 }))).toEqual({
      code: "RATE_LIMITED",
      retryAfterSeconds: 0,
    });
  });
});
