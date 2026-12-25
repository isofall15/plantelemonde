// Les listes de langues, lues dans src/i18n/locales.ts. Les scripts Node ne peuvent pas importer du
// TypeScript, et une deuxième liste écrite à la main finirait par diverger de la première.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import ts from "typescript";

const source = fileURLToPath(new URL("../src/i18n/locales.ts", import.meta.url));

/** La liste de codes d'une constante, écrite en toutes lettres. */
function readList(file, name) {
  let found;
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === name) {
      let value = node.initializer;
      while (value && (ts.isAsExpression(value) || ts.isSatisfiesExpression(value))) value = value.expression;
      if (value && ts.isArrayLiteralExpression(value) && value.elements.every(ts.isStringLiteral)) {
        found = value.elements.map((element) => element.text);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  if (!found) throw new Error(`locales.ts : « ${name} » doit être une liste de codes écrits en toutes lettres`);
  return found;
}

/**
 * `served` : les langues en production. `all` : toutes celles qui ont un fichier de messages.
 * @param {string} [code] contenu de locales.ts.
 */
export function readLocales(code = readFileSync(source, "utf8")) {
  const file = ts.createSourceFile("locales.ts", code, ts.ScriptTarget.Latest, true);
  const validated = readList(file, "validatedLocales");
  const drafts = readList(file, "draftLocales");
  const released = readList(file, "releasedDrafts");

  const unknown = released.filter((locale) => !drafts.includes(locale));
  if (unknown.length > 0) throw new Error(`locales.ts : ${unknown.join(", ")} publiée sans être un brouillon`);

  return { validated, drafts, released, served: [...validated, ...released], all: [...validated, ...drafts] };
}

/**
 * Les langues qu'un build sert : avec les brouillons dans un build d'essai.
 * @param {Record<string, string | undefined>} [env]
 */
export function builtLocales(env = process.env) {
  const { served, all } = readLocales();
  return env.NEXT_PUBLIC_I18N_PREVIEW_DRAFTS === "1" ? all : served;
}
