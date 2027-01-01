// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  checkTranslations,
  completeLocales,
  findFrenchTypographyErrors,
  findUsedKeys,
} from "../../scripts/check-i18n.mjs";

import { locales } from "@/i18n/locales";

const nbsp = " ";

const source = (code: string, path = "src/components/home/fixture.tsx") => ({ path, code });

// Un composant qui utilise les deux clés du jeu de données de référence.
const usesBothKeys = source(`
  const t = useTranslations("home");
  t("title");
  t("slogan");
`);

const valid = {
  fr: { home: { title: "Accueil", slogan: "Reboisons" }, nav: {} },
  en: { home: { title: "Home", slogan: "Let’s reforest" }, nav: {} },
};

const check = (messages: Record<string, object>, files = [usesBothKeys]) =>
  checkTranslations({ messages, files });

it("contrôle exactement les langues validées de l'application", () => {
  expect(completeLocales).toEqual([...locales]);
});

it("ne signale rien sur un jeu de données correct", () => {
  expect(check(valid)).toEqual([]);
});

describe("clés manquantes", () => {
  it("détecte une clé française absente de l'anglais", () => {
    const messages = { ...valid, en: { home: { title: "Home" }, nav: {} } };
    expect(check(messages)).toEqual(["en.json : clé manquante « home.slogan » (présente dans fr.json)"]);
  });

  it("détecte une clé anglaise absente du français", () => {
    const messages = { ...valid, en: { home: { ...valid.en.home, extra: "More" }, nav: {} } };
    expect(check(messages)).toEqual(["fr.json : clé manquante « home.extra » (présente dans en.json)"]);
  });

  it("détecte un espace de noms absent, même vide", () => {
    const messages = { ...valid, en: { home: valid.en.home } };
    expect(check(messages)).toEqual(["en.json : espace de noms manquant « nav » (présent dans fr.json)"]);
  });

  it("compare aussi les clés imbriquées", () => {
    const messages = {
      fr: { home: { title: "Accueil", slogan: "Reboisons", steps: { one: "Creuser" } }, nav: {} },
      en: { home: { title: "Home", slogan: "Let’s reforest", steps: {} }, nav: {} },
    };
    const files = [usesBothKeys, source(`const t = useTranslations("home"); t("steps.one");`)];
    expect(check(messages, files)).toEqual(["en.json : clé manquante « home.steps.one » (présente dans fr.json)"]);
  });
});

describe("valeurs vides", () => {
  it.each(["", "   ", nbsp])("détecte la valeur %j", (value) => {
    const messages = { ...valid, en: { home: { title: "Home", slogan: value }, nav: {} } };
    expect(check(messages)).toEqual(["en.json : valeur vide ou non textuelle pour « home.slogan »"]);
  });

  it("détecte une valeur qui n'est pas du texte", () => {
    const messages = { ...valid, en: { home: { title: "Home", slogan: null as unknown as string }, nav: {} } };
    expect(check(messages)).toEqual(["en.json : valeur vide ou non textuelle pour « home.slogan »"]);
  });
});

describe("typographie française", () => {
  it.each([":", ";", "!", "?"])("détecte une espace normale avant « %s »", (sign) => {
    expect(findFrenchTypographyErrors(`Bonjour ${sign}`)).toEqual([
      `espace normale avant « ${sign} » : utilisez une espace insécable (U+00A0)`,
    ]);
  });

  it.each([":", ";", "!", "?"])("accepte une espace insécable avant « %s »", (sign) => {
    expect(findFrenchTypographyErrors(`Bonjour${nbsp}${sign}`)).toEqual([]);
  });

  it.each([":", ";", "!", "?"])("détecte une espace manquante avant « %s »", (sign) => {
    expect(findFrenchTypographyErrors(`Bonjour${sign}`)).toEqual([
      `espace insécable (U+00A0) manquante avant « ${sign} »`,
    ]);
  });

  it.each([
    [" ", "U+202F"],
    [" ", "U+2009"],
  ])("exige U+00A0 plutôt que %j", (space, code) => {
    expect(findFrenchTypographyErrors(`Prêt${space}?`)).toEqual([
      `espace ${code} avant « ? » : utilisez une espace insécable (U+00A0)`,
    ]);
  });

  it.each([
    ["Visitez https://www.plantelemonde.com", "une adresse web"],
    ["Rendez-vous à 10:30", "une heure"],
    [`Vraiment${nbsp}?!`, "deux signes à la suite"],
    ["Plantée le {date, date, ::dMMMM}", "un format de date ICU"],
    ["{count, plural, one {# arbre} other {# arbres}}", "un pluriel ICU"],
    [`Il a dit «${nbsp}merci${nbsp}».`, "des guillemets bien espacés"],
    ["L’arbre de l’école…", "des apostrophes typographiques"],
  ])("accepte %j (%s)", (value) => {
    expect(findFrenchTypographyErrors(value)).toEqual([]);
  });

  it.each([
    ["« merci »", ["espace normale avant « » » : utilisez une espace insécable (U+00A0)", "espace normale après « « » : utilisez une espace insécable (U+00A0)"]],
    ["«merci»", ["espace insécable (U+00A0) manquante avant « » »", "espace insécable (U+00A0) manquante après « « »"]],
    ["L'arbre", ["apostrophe droite (') : utilisez l'apostrophe typographique (’)"]],
    ['Un "arbre"', ['guillemets droits (") : utilisez « »']],
    ["Chargement...", ["trois points (...) : utilisez le caractère « … »"]],
  ])("signale %j", (value, expected) => {
    expect(findFrenchTypographyErrors(value)).toEqual(expected);
  });

  it("fait échouer le contrôle, avec la clé en cause", () => {
    const messages = { ...valid, fr: { home: { title: "Accueil", slogan: "Prêt ?" }, nav: {} } };
    expect(check(messages)).toEqual([
      "fr.json : « home.slogan » : espace normale avant « ? » : utilisez une espace insécable (U+00A0)",
    ]);
  });

  it("ne s'applique pas à l'anglais", () => {
    const messages = { ...valid, en: { home: { title: "Home", slogan: "Ready?" }, nav: {} } };
    expect(check(messages)).toEqual([]);
  });
});

describe("clés inutilisées", () => {
  it("détecte une clé que le code n'appelle jamais", () => {
    const files = [source(`const t = useTranslations("home"); t("title");`)];
    expect(check(valid, files)).toEqual(["fr.json : clé inutilisée « home.slogan »"]);
  });

  it("ne confond pas deux espaces de noms qui ont une clé du même nom", () => {
    const messages = {
      fr: { home: { title: "Accueil" }, about: { title: "À propos" } },
      en: { home: { title: "Home" }, about: { title: "About" } },
    };
    const files = [source(`const t = useTranslations("home"); t("title");`)];
    expect(check(messages, files)).toEqual(["fr.json : clé inutilisée « about.title »"]);
  });

  it("détecte une clé appelée dans le code mais absente des messages", () => {
    const files = [usesBothKeys, source(`const t = useTranslations("home");\nt("missing");`, "src/a.tsx")];
    expect(check(valid, files)).toEqual(["src/a.tsx:2 : clé « home.missing » absente de fr.json"]);
  });

  it("n'exige pas l'existence d'une clé testée avec t.has()", () => {
    const files = [usesBothKeys, source(`const t = useTranslations("home"); t.has("maybe");`)];
    expect(check(valid, files)).toEqual([]);
  });
});

describe("findUsedKeys", () => {
  const keysIn = (code: string) => findUsedKeys([source(code)]).keys.map(({ key }) => key);
  const prefixesIn = (code: string) => [...findUsedKeys([source(code)]).prefixes];

  it.each([
    ["useTranslations", `const t = useTranslations("home"); t("title");`, ["home.title"]],
    ["getTranslations", `async function f() { const t = await getTranslations("home"); t("title"); }`, ["home.title"]],
    ["la forme objet", `const t = await getTranslations({ locale, namespace: "home" }); t("title");`, ["home.title"]],
    ["sans espace de noms", `const t = useTranslations(); t("home.title");`, ["home.title"]],
    ["t.rich", `const t = useTranslations("home"); t.rich("title", {});`, ["home.title"]],
    ["une condition", `const t = useTranslations("home"); t(ok ? "yes" : "no");`, ["home.yes", "home.no"]],
  ])("reconnaît %s", (_name, code, expected) => {
    expect(keysIn(code)).toEqual(expected);
  });

  it("suit la portée de chaque traducteur", () => {
    const code = `
      async function generateMetadata() {
        const t = await getTranslations("about");
        return t("title");
      }
      async function Page() {
        const t = await getTranslations("home");
        return t("title");
      }
    `;
    expect(keysIn(code)).toEqual(["about.title", "home.title"]);
  });

  it("ignore une fonction qui porte le même nom dans une autre portée", () => {
    const code = `
      const t = useTranslations("home");
      const labels = items.map((t) => t("pas une clé"));
      function other(t) { return t("pas une clé non plus"); }
    `;
    expect(keysIn(code)).toEqual([]);
  });

  it("retient le début d'une clé construite", () => {
    expect(prefixesIn('const t = useTranslations("plant"); t(`status.${value}`);')).toEqual(["plant.status."]);
  });

  it("retient tout l'espace de noms quand la clé est une variable", () => {
    expect(prefixesIn(`const t = useTranslations("plant"); t(key);`)).toEqual(["plant."]);
  });

  it("compte les titres et descriptions que seo.ts déclare pour les moteurs de recherche", () => {
    const seo = source(
      `export const staticPages = { "/carte": { title: "pages.map.title", description: "pages.map.description", sitemap: true } };`,
      "src/constants/seo.ts",
    );

    expect(findUsedKeys([seo]).keys.map(({ key }) => key)).toEqual(["pages.map.title", "pages.map.description"]);
  });

  it("ne prend pas un titre ou une description écrit ailleurs pour une clé de traduction", () => {
    expect(keysIn(`const card = { title: "Awa", description: "pages.map.description" };`)).toEqual([]);
  });

  it("refuse un espace de noms calculé", () => {
    expect(findUsedKeys([source(`const t = useTranslations(namespace);`, "src/a.tsx")]).errors).toEqual([
      "src/a.tsx:1 : l'espace de noms doit être écrit en toutes lettres",
    ]);
  });
});

// « wo » : une langue que locales.ts ne déclare pas, pour ne pas dépendre des brouillons publiés.
describe("langue à l'essai", () => {
  it("peut être incomplète", () => {
    expect(check({ ...valid, wo: { home: { title: "Dalal ak jàmm" } } })).toEqual([]);
  });

  it("ne peut pas contenir de clé inconnue", () => {
    expect(check({ ...valid, wo: { home: { typo: "…" } } })).toEqual([
      "wo.json : clé inconnue « home.typo » (absente de fr.json)",
    ]);
  });

  it("ne peut pas contenir de valeur vide", () => {
    expect(check({ ...valid, wo: { home: { title: "" } } })).toEqual([
      "wo.json : valeur vide ou non textuelle pour « home.title »",
    ]);
  });
});
