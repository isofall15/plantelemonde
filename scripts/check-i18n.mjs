// Contrôle des traductions (`npm run check:i18n`, exécuté par verify et par la CI) :
// mêmes clés et mêmes variables dans toutes les langues, aucune valeur vide, aucune clé
// inutilisée, typographie française.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { parse, TYPE } from "@formatjs/icu-messageformat-parser";
import ts from "typescript";

import { readLocales } from "./locales.mjs";

const { served, all } = readLocales();

// Langues servies : leurs fichiers doivent être complets. La commande l'exige aussi des brouillons
// (es, pt, ar), pour qu'une langue relue puisse être publiée en changeant une seule constante.
export const completeLocales = served;
const reference = "fr";

const NBSP = " ";

const isTree = (value) => typeof value === "object" && value !== null;

/** Aplatit des messages imbriqués : { a: { b: "x" } } donne Map { "a.b" => "x" }. */
export function flattenMessages(messages, prefix = "") {
  const leaves = new Map();
  for (const [key, value] of Object.entries(messages)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (isTree(value)) {
      for (const [leaf, text] of flattenMessages(value, path)) leaves.set(leaf, text);
    } else {
      leaves.set(path, value);
    }
  }
  return leaves;
}

/** Fautes de typographie française d'une valeur. */
export function findFrenchTypographyErrors(value) {
  // Dans ICU, « ::  » introduit un format de date ou de nombre : ce n'est pas de la ponctuation.
  const text = value.replace(/,\s*::/g, ",");
  const errors = new Set();

  for (const match of text.matchAll(/[:;!?»]/g)) {
    const sign = match[0];
    const before = text[match.index - 1];
    const after = text[match.index + 1];
    if (before === undefined || before === NBSP) continue;

    if (before === " ") {
      errors.add(`espace normale avant « ${sign} » : utilisez une espace insécable (U+00A0)`);
    } else if (/\s/u.test(before)) {
      const code = before.codePointAt(0).toString(16).toUpperCase().padStart(4, "0");
      errors.add(`espace U+${code} avant « ${sign} » : utilisez une espace insécable (U+00A0)`);
    } else if (sign === "»") {
      errors.add("espace insécable (U+00A0) manquante avant « » »");
    } else if (sign === ":") {
      // Sans espace, « : » reste permis dans une adresse (https://) ou une heure (10:30).
      if (after === undefined || /\s/u.test(after)) {
        errors.add("espace insécable (U+00A0) manquante avant « : »");
      }
    } else if (!/[!?…]/.test(before)) {
      errors.add(`espace insécable (U+00A0) manquante avant « ${sign} »`);
    }
  }

  if (/« /.test(text)) {
    errors.add("espace normale après « « » : utilisez une espace insécable (U+00A0)");
  } else if (/«(?![  ])/u.test(text)) {
    errors.add("espace insécable (U+00A0) manquante après « « »");
  }
  if (text.includes("'")) errors.add("apostrophe droite (') : utilisez l'apostrophe typographique (’)");
  if (text.includes('"')) errors.add('guillemets droits (") : utilisez « »');
  if (text.includes("...")) errors.add("trois points (...) : utilisez le caractère « … »");

  return [...errors];
}

/** Les variables et les balises d'un message ICU, telles que next-intl les lira. */
function messageArguments(value) {
  const names = new Set();
  const visit = (nodes) => {
    for (const node of nodes) {
      if (node.type === TYPE.tag) {
        names.add(`<${node.value}>`);
        visit(node.children);
        continue;
      }
      if (node.type !== TYPE.literal && node.type !== TYPE.pound) names.add(`{${node.value}}`);
      for (const option of Object.values(node.options ?? {})) visit(option.value);
    }
  };
  visit(parse(value));
  return [...names].sort().join(" ");
}

/** Faute de syntaxe, ou variables différentes de celles du français : `null` si tout va bien. */
export function findArgumentError(original, translation) {
  let found;
  try {
    found = messageArguments(translation);
  } catch (error) {
    return `message illisible (${error.message})`;
  }
  const expected = messageArguments(original);
  return found === expected ? null : `variables « ${found} » au lieu de « ${expected} »`;
}

// Les titres et descriptions des pages publiques y sont écrits en clés, puis lus par un traducteur
// que ce contrôle ne peut pas suivre : il les relève donc à la source.
const keyCatalogue = "src/constants/seo.ts";
const catalogueFields = new Set(["title", "description"]);

const factories = new Set(["useTranslations", "getTranslations"]);
const translatorMethods = new Set(["rich", "markup", "raw", "has"]);

/** Espace de noms d'un appel à useTranslations ou getTranslations, ou `undefined` si ce n'en est pas un. */
function readFactoryCall(node) {
  if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression)) return undefined;
  if (!factories.has(node.expression.text)) return undefined;

  const [argument] = node.arguments;
  if (!argument) return { namespace: "" };
  if (ts.isStringLiteralLike(argument)) return { namespace: argument.text };
  if (ts.isObjectLiteralExpression(argument)) {
    const property = argument.properties.find((item) => item.name?.text === "namespace");
    if (!property) return { namespace: "" };
    if (ts.isPropertyAssignment(property) && ts.isStringLiteralLike(property.initializer)) {
      return { namespace: property.initializer.text };
    }
  }
  return { namespace: null };
}

function unwrap(node) {
  let current = node;
  while (current && (ts.isAwaitExpression(current) || ts.isParenthesizedExpression(current))) {
    current = current.expression;
  }
  return current;
}

/**
 * Relève les clés de traduction utilisées dans des fichiers source.
 * `keys` : clés écrites en toutes lettres. `prefixes` : débuts de clés construites à
 * l'exécution, qui marquent comme utilisé tout ce qui commence ainsi.
 */
export function findUsedKeys(files) {
  const keys = [];
  const prefixes = new Set();
  const errors = [];

  for (const { path, code } of files) {
    const kind = path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    const source = ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true, kind);
    const locate = (node) => `${path}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;

    const record = (namespace, argument, call, optional) => {
      const prefix = namespace ? `${namespace}.` : "";
      if (argument && ts.isStringLiteralLike(argument)) {
        keys.push({ key: prefix + argument.text, location: locate(call), optional });
      } else if (argument && ts.isConditionalExpression(argument)) {
        record(namespace, argument.whenTrue, call, optional);
        record(namespace, argument.whenFalse, call, optional);
      } else if (argument && ts.isTemplateExpression(argument)) {
        prefixes.add(prefix + argument.head.text);
      } else {
        prefixes.add(prefix);
      }
    };

    const visit = (node, parentScopes) => {
      const opensScope = ts.isSourceFile(node) || ts.isBlock(node) || ts.isFunctionLike(node);
      const scopes = opensScope ? [new Map(), ...parentScopes] : parentScopes;

      const factory = readFactoryCall(node);
      if (factory?.namespace === null) {
        errors.push(`${locate(node)} : l'espace de noms doit être écrit en toutes lettres`);
      }

      if ((ts.isVariableDeclaration(node) || ts.isParameter(node)) && ts.isIdentifier(node.name)) {
        // Une variable du même nom masque le traducteur d'une portée englobante.
        const initializer = unwrap(node.initializer);
        const bound = initializer ? readFactoryCall(initializer) : undefined;
        scopes[0].set(node.name.text, bound?.namespace ?? null);
      }

      if (
        path === keyCatalogue &&
        ts.isPropertyAssignment(node) &&
        catalogueFields.has(node.name.text) &&
        ts.isStringLiteralLike(node.initializer)
      ) {
        keys.push({ key: node.initializer.text, location: locate(node), optional: false });
      }

      if (ts.isCallExpression(node)) {
        let callee = node.expression;
        let method;
        if (ts.isPropertyAccessExpression(callee) && translatorMethods.has(callee.name.text)) {
          method = callee.name.text;
          callee = callee.expression;
        }
        if (ts.isIdentifier(callee)) {
          const namespace = scopes.find((scope) => scope.has(callee.text))?.get(callee.text);
          if (typeof namespace === "string") record(namespace, node.arguments[0], node, method === "has");
        }
      }

      ts.forEachChild(node, (child) => visit(child, scopes));
    };

    visit(source, []);
  }

  return { keys, prefixes, errors };
}

/**
 * @param {{ messages: Record<string, object>, files: { path: string, code: string }[], complete?: string[] }} input
 *   `messages` : contenu de chaque fichier de traduction, par langue.
 *   `complete` : les langues dont le fichier doit avoir toutes les clés.
 * @returns {string[]} un message par problème trouvé.
 */
export function checkTranslations({ messages, files, complete = completeLocales }) {
  const errors = [];
  const leaves = Object.fromEntries(
    Object.entries(messages).map(([locale, content]) => [locale, flattenMessages(content)]),
  );
  const referenceLeaves = leaves[reference];

  // La commande exige la présence de chaque fichier avant d'en arriver là.
  for (const locale of complete.filter((candidate) => candidate !== reference && candidate in messages)) {
    const pairs = [
      [reference, locale],
      [locale, reference],
    ];
    for (const [present, absent] of pairs) {
      for (const namespace of Object.keys(messages[present])) {
        if (!(namespace in messages[absent])) {
          errors.push(`${absent}.json : espace de noms manquant « ${namespace} » (présent dans ${present}.json)`);
        }
      }
      for (const key of leaves[present].keys()) {
        if (!leaves[absent].has(key)) {
          errors.push(`${absent}.json : clé manquante « ${key} » (présente dans ${present}.json)`);
        }
      }
    }
  }

  for (const [locale, values] of Object.entries(leaves)) {
    for (const [key, value] of values) {
      if (typeof value !== "string" || value.trim() === "") {
        errors.push(`${locale}.json : valeur vide ou non textuelle pour « ${key} »`);
      } else if (locale === reference) {
        for (const problem of findFrenchTypographyErrors(value)) {
          errors.push(`${locale}.json : « ${key} » : ${problem}`);
        }
      }
      if (!complete.includes(locale) && !referenceLeaves.has(key)) {
        errors.push(`${locale}.json : clé inconnue « ${key} » (absente de ${reference}.json)`);
      }
      const original = referenceLeaves.get(key);
      if (locale !== reference && typeof value === "string" && typeof original === "string") {
        const problem = findArgumentError(original, value);
        if (problem) errors.push(`${locale}.json : « ${key} » : ${problem}`);
      }
    }
  }

  const used = findUsedKeys(files);
  errors.push(...used.errors);

  const exactKeys = new Set(used.keys.map(({ key }) => key));
  for (const key of referenceLeaves.keys()) {
    const isUsed =
      // Une clé lue avec t.raw() peut désigner tout un groupe.
      [...exactKeys].some((usedKey) => key === usedKey || key.startsWith(`${usedKey}.`)) ||
      [...used.prefixes].some((prefix) => key.startsWith(prefix));
    if (!isUsed) errors.push(`${reference}.json : clé inutilisée « ${key} »`);
  }

  for (const { key, location, optional } of used.keys) {
    const exists = [...referenceLeaves.keys()].some((leaf) => leaf === key || leaf.startsWith(`${key}.`));
    if (!exists && !optional) errors.push(`${location} : clé « ${key} » absente de ${reference}.json`);
  }

  return errors;
}

function main() {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const messagesDirectory = join(root, "src", "i18n", "messages");

  const messages = {};
  for (const file of readdirSync(messagesDirectory).filter((name) => name.endsWith(".json"))) {
    try {
      messages[file.slice(0, -5)] = JSON.parse(readFileSync(join(messagesDirectory, file), "utf8"));
    } catch (error) {
      console.error(`check:i18n : ${file} n'est pas un JSON valide\n${error.message}`);
      process.exit(1);
    }
  }
  for (const locale of all) {
    if (!messages[locale]) {
      console.error(`check:i18n : fichier manquant src/i18n/messages/${locale}.json`);
      process.exit(1);
    }
  }

  const files = readdirSync(join(root, "src"), { recursive: true })
    .filter((name) => /\.tsx?$/.test(name) && !name.endsWith(".d.ts"))
    .map((name) => ({
      path: `src/${name.replaceAll("\\", "/")}`,
      code: readFileSync(join(root, "src", name), "utf8"),
    }));

  const errors = checkTranslations({ messages, files, complete: all });
  if (errors.length > 0) {
    console.error(`check:i18n : ${errors.length} problème(s)\n${errors.map((error) => `  - ${error}`).join("\n")}`);
    process.exit(1);
  }

  const count = flattenMessages(messages[reference]).size;
  console.log(`check:i18n : ${count} clés vérifiées en ${all.join(", ")}, aucun problème.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
