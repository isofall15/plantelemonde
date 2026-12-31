// Demande du porteur de projet (31 décembre 2026) : tout ce qu'une personne lit ou voit parle de
// « sponsoring », plus de « don ». Les noms internes du code et de la base restent en `donation`.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { routing } from "@/i18n/routing";

import nextConfig from "../../next.config";

const locales = ["fr", "en", "es", "pt", "ar"] as const;
type Locale = (typeof locales)[number];

const load = (locale: Locale) =>
  JSON.parse(readFileSync(`src/i18n/messages/${locale}.json`, "utf8")) as Record<string, unknown>;

function entries(node: unknown, path: string[] = []): [string, string][] {
  if (typeof node === "string") return [[path.join("."), node]];
  return Object.entries(node as Record<string, unknown>).flatMap(([key, value]) => entries(value, [...path, key]));
}

/** Le mot entier : « donner », « données » ou « donc » ne sont pas visés. */
const word = (list: string) => new RegExp(`(?<![\\p{L}])(?:${list})(?![\\p{L}])`, "iu");
const forbidden: Record<Locale, RegExp> = {
  fr: word("dons?|donateurs?|donatrices?|donations?"),
  en: word("donat(?:e|es|ed|ing|ion|ions)|donors?"),
  es: word("donar|donación|donaciones|donantes?|donativos?"),
  pt: word("doar|doaç(?:ão|ões)|doador(?:es)?|donativos?"),
  // Sans les voyelles brèves, qui varient d'un texte à l'autre.
  ar: /تبرع|متبرع/u,
};
const bare = (value: string) => value.replace(/[\u064B-\u0652]/g, "");

describe.each(locales)("messages %s", (locale) => {
  it("ne parlent plus de don", () => {
    const left = entries(load(locale)).filter(([, value]) => forbidden[locale].test(bare(value)));
    expect(left.map(([key]) => key)).toEqual([]);
  });
});

describe("le bouton principal", () => {
  const at = (locale: Locale, key: string) => new Map(entries(load(locale))).get(key);

  it.each([
    ["fr", "Sponsoriser un arbre"],
    ["en", "Sponsor a tree"],
  ] as const)("dit la même chose partout en %s", (locale, label) => {
    for (const key of ["nav.donate", "pages.donate.title", "donate.submitEmpty", "dashboard.donations.give"]) {
      expect(at(locale, key), key).toBe(label);
    }
  });
});

describe("les adresses", () => {
  const paths = routing.pathnames as Record<string, string | Record<string, string>>;

  it.each([
    ["/sponsoring", "/sponsoring", "/sponsor"],
    ["/sponsoring/retour", "/sponsoring/retour", "/sponsor/return"],
    ["/sponsoring/recu", "/sponsoring/recu", "/sponsor/receipt"],
    ["/dashboard/sponsoring", "/dashboard/sponsoring", "/dashboard/sponsorships"],
  ])("%s est déclarée dans les deux langues", (key, fr, en) => {
    expect(paths[key]).toEqual({ fr, en });
  });

  // Les reçus déjà envoyés par e-mail gardent l'ancienne adresse : elle doit continuer d'ouvrir.
  it("les anciennes adresses mènent aux nouvelles, pour toujours", async () => {
    const redirects = await nextConfig.redirects!();
    expect(redirects).toEqual(
      expect.arrayContaining(
        [
          ["/fr/don", "/fr/sponsoring"],
          ["/fr/don/retour", "/fr/sponsoring/retour"],
          ["/fr/don/recu", "/fr/sponsoring/recu"],
          ["/en/donate", "/en/sponsor"],
          ["/en/donate/return", "/en/sponsor/return"],
          ["/en/donate/receipt", "/en/sponsor/receipt"],
          ["/fr/dashboard/dons", "/fr/dashboard/sponsoring"],
          ["/en/dashboard/donations", "/en/dashboard/sponsorships"],
        ].map(([source, destination]) => ({ source, destination, permanent: true })),
      ),
    );
  });
});

describe("les icônes", () => {
  const sources = (folder: string): string[] =>
    readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? sources(join(folder, entry.name)) : [join(folder, entry.name)],
    );

  it("aucun composant ne garde une icône de don", () => {
    const left = sources("src/components").filter((file) => /\b(HeartHandshake|HandCoins|HandHeart|Gift)\b/.test(readFileSync(file, "utf8")));
    expect(left).toEqual([]);
  });

  it("aucune page du sponsoring ne garde le cœur", () => {
    const left = sources("src/components/donate").filter((file) => /\bHeart\b/.test(readFileSync(file, "utf8")));
    expect(left).toEqual([]);
  });
});
