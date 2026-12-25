// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { findHardcodedText } from "./helpers/find-hardcoded-text";

const texts = (code: string) => findHardcodedText(code).map(({ text }) => text);

describe("findHardcodedText", () => {
  it.each([
    ["le contenu d'un élément", "<p>Bonjour</p>", ["Bonjour"]],
    ["le contenu d'un fragment", "<>Planter un arbre</>", ["Planter un arbre"]],
    ["une chaîne entre accolades", '<p>{"Bonjour"}</p>', ["Bonjour"]],
    ["les deux branches d'une condition", '<p>{ok ? "Oui" : "Non"}</p>', ["Oui", "Non"]],
    ["un texte conditionnel", '<p>{ready && "Prêt"}</p>', ["Prêt"]],
    ["une valeur de repli", '<p>{name ?? "Anonyme"}</p>', ["Anonyme"]],
    ["un gabarit de chaîne", "<p>{`Bonjour ${name}`}</p>", ["Bonjour"]],
    ["du texte arabe", "<p>مرحبا</p>", ["مرحبا"]],
    ["un aria-label", '<button aria-label="Fermer" />', ["Fermer"]],
    ["un placeholder", '<input placeholder="Votre prénom" />', ["Votre prénom"]],
    ["un alt entre accolades", '<MediaFrame alt={"Un baobab"} />', ["Un baobab"]],
    ["une prop de libellé", '<Modal closeLabel="Fermer" />', ["Fermer"]],
    ["un titre de métadonnées", 'export const metadata = { title: "Contact" };', ["Contact"]],
    [
      "une description imbriquée dans les métadonnées",
      'export const metadata = { openGraph: { description: "Reboisons" } };',
      ["Reboisons"],
    ],
  ])("détecte %s", (_name, code, expected) => {
    expect(texts(code)).toEqual(expected);
  });

  it.each([
    ["une traduction", '<p>{t("slogan")}</p>'],
    ["une constante", "<h1>{SITE_NAME}</h1>"],
    ["des classes", '<p className="text-body text-gray">{text}</p>'],
    ["une condition sur un statut", '<p>{status === "pending" ? t("pending") : t("done")}</p>'],
    ["des attributs techniques", '<a href="/contact" data-testid="lien" type="button">{label}</a>'],
    ["un symbole", "<span>·</span>"],
    ["des chiffres", "<span>42 %</span>"],
    ["une image décorative", '<MediaFrame alt="" />'],
    ["un aria-label traduit", '<nav aria-label={t("languages")} />'],
    ["des métadonnées calculées", "export const metadata = { title: SITE_NAME };"],
  ])("accepte %s", (_name, code) => {
    expect(texts(code)).toEqual([]);
  });

  it("donne le numéro de ligne", () => {
    expect(findHardcodedText("const a = 1;\nexport const P = () => <p>Bonjour</p>;")).toEqual([
      { line: 2, text: "Bonjour" },
    ]);
  });
});

describe("code source de l'application", () => {
  // Le styleguide est un outil interne, absent de la production, en français (D-016).
  const excluded = ["components/ui/styleguide/", "app/[locale]/styleguide/"];

  const files = readdirSync("src", { recursive: true, encoding: "utf8" })
    .map((path) => path.replaceAll("\\", "/"))
    .filter((path) => path.endsWith(".tsx") && !excluded.some((prefix) => path.startsWith(prefix)));

  it("parcourt bien les composants et les pages", () => {
    expect(files).toEqual(
      expect.arrayContaining([
        "app/[locale]/page.tsx",
        "app/[locale]/layout.tsx",
        "components/layout/language-switcher.tsx",
        "components/ui/button.tsx",
      ]),
    );
  });

  it("ne contient aucun texte visible codé en dur", () => {
    const findings = files.flatMap((path) =>
      findHardcodedText(readFileSync(`src/${path}`, "utf8"), path).map(
        ({ line, text }) => `src/${path}:${line}  « ${text} »`,
      ),
    );

    expect(findings).toEqual([]);
    // Tous les composants sont lus et analysés : sous la couverture, avec la suite entière en
    // parallèle, cela dépasse les cinq secondes accordées par défaut.
  }, 30_000);
});
