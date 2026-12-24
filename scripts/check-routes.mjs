// Contrôle des points d'entrée du serveur (`npm run check:routes`, exécuté par verify et par la CI).
// Il échoue si une route, une action serveur ou une page privée n'est pas déclarée dans
// src/lib/security/route-policy.ts, ou ne passe pas par withApi, withAction ou une garde d'accès.
//
// Usage : node scripts/check-routes.mjs [--root <dossier du projet>]
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import ts from "typescript";

const policyFile = "src/lib/security/route-policy.ts";
const apiHandler = "@/lib/security/api-handler";
const actionHandler = "@/lib/security/action-handler";
const guardModules = {
  guardPage: "@/lib/auth/page-guard",
  requireUser: "@/lib/auth/guards",
  requireRole: "@/lib/auth/guards",
  requireStaff: "@/lib/auth/guards",
};

const httpMethods = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);
// Groupes de routes réservés aux zones privées : rien n'y entre sans zone déclarée.
const privateGroups = new Set(["(dashboard)", "(admin)", "(private)"]);

function parse(path, code) {
  const kind = /\.[jt]sx$/.test(path) ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  return ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true, kind);
}

const locate = (path, source, node) => `${path}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;

/** Le nom est-il importé de ce module, sans alias ? Une fonction locale du même nom ne compte pas. */
function isImported(source, name, module) {
  return source.statements.some(
    (statement) =>
      ts.isImportDeclaration(statement) &&
      statement.moduleSpecifier.text === module &&
      statement.importClause?.namedBindings &&
      ts.isNamedImports(statement.importClause.namedBindings) &&
      statement.importClause.namedBindings.elements.some((item) => !item.propertyName && item.name.text === name),
  );
}

const hasModifier = (node, kind) =>
  ts.canHaveModifiers(node) && (ts.getModifiers(node) ?? []).some((modifier) => modifier.kind === kind);
const isExported = (node) => hasModifier(node, ts.SyntaxKind.ExportKeyword);

/** Propriété d'un objet littéral, ou `undefined`. */
function findProperty(node, name) {
  if (!node || !ts.isObjectLiteralExpression(node)) return undefined;
  return node.properties.find((property) => property.name?.text === name);
}

function readString(node, name) {
  const property = findProperty(node, name);
  return property && ts.isPropertyAssignment(property) && ts.isStringLiteralLike(property.initializer)
    ? property.initializer.text
    : null;
}

/** L'appel `wrapper(options, …)` d'une déclaration, ou `null` si elle ne passe pas par lui. */
function wrapperCall(source, declaration, wrapper, module) {
  const call = declaration.initializer;
  if (!call || !ts.isCallExpression(call) || !ts.isIdentifier(call.expression)) return null;
  if (call.expression.text !== wrapper || !isImported(source, wrapper, module)) return null;
  return call;
}

/** Segments d'un fichier de src/app, sans le nom du fichier. */
const directoriesOf = (path) => path.slice("src/app/".length).split("/").slice(0, -1);
/** Chemin d'URL correspondant : les groupes de routes « (x) » n'en font pas partie. */
const urlOf = (directories) => `/${directories.filter((part) => !/^\(.+\)$/.test(part)).join("/")}`;

function checkRouteFile({ path, code }, apiRoutes, seen, errors) {
  const source = parse(path, code);
  const url = urlOf(directoriesOf(path));

  for (const statement of source.statements) {
    const where = locate(path, source, statement);

    if (ts.isExportDeclaration(statement) || ts.isExportAssignment(statement)) {
      if (ts.isExportDeclaration(statement) && statement.isTypeOnly) continue;
      errors.push(`${where} : une route s'écrit « export const GET = withApi(…) », sans réexport`);
      continue;
    }
    if (!isExported(statement)) continue;
    if (ts.isFunctionDeclaration(statement) && httpMethods.has(statement.name?.text)) {
      errors.push(`${where} : ${statement.name.text} n'est pas enveloppée dans withApi (importé de ${apiHandler})`);
      continue;
    }
    if (!ts.isVariableStatement(statement)) continue;

    for (const declaration of statement.declarationList.declarations) {
      if (!ts.isIdentifier(declaration.name)) {
        errors.push(`${where} : une route n'exporte pas par déstructuration`);
        continue;
      }
      const method = declaration.name.text;
      if (!httpMethods.has(method)) continue;

      const call = wrapperCall(source, declaration, "withApi", apiHandler);
      if (!call) {
        errors.push(`${where} : ${method} n'est pas enveloppée dans withApi (importé de ${apiHandler})`);
        continue;
      }

      const [options] = call.arguments;
      const expected = `${method} ${url}`;
      const key = readString(options, "route");
      if (key !== expected) {
        errors.push(`${where} : withApi doit recevoir route: "${expected}" (lu : ${key === null ? "rien" : `"${key}"`})`);
        continue;
      }
      seen.add(expected);

      if (!Object.hasOwn(apiRoutes, expected)) {
        errors.push(`${where} : « ${expected} » n'est pas déclarée dans apiRoutes (${policyFile})`);
        continue;
      }
      if (apiRoutes[expected].auth === "cron" && !url.startsWith("/api/cron/")) {
        errors.push(`${where} : auth "cron" n'est permise que sous /api/cron/`);
      }
      if (apiRoutes[expected].auth === "webhook") {
        if (!url.startsWith("/api/webhooks/")) {
          errors.push(`${where} : auth "webhook" n'est permise que sous /api/webhooks/`);
        }
        if (!findProperty(options, "verifySignature")) {
          errors.push(`${where} : un webhook doit vérifier la signature de l'appel (verifySignature)`);
        }
      }
    }
  }
}

const startsWithUseServer = (statements) => {
  for (const statement of statements) {
    if (!ts.isExpressionStatement(statement) || !ts.isStringLiteral(statement.expression)) return false;
    if (statement.expression.text === "use server") return true;
  }
  return false;
};

function checkActions({ path, code }, serverActions, seen, errors) {
  if (!code.includes("use server")) return;
  const source = parse(path, code);

  const findInline = (node) => {
    if (ts.isFunctionLike(node) && node.body && ts.isBlock(node.body) && startsWithUseServer(node.body.statements)) {
      errors.push(
        `${locate(path, source, node)} : action serveur déclarée en ligne. ` +
          "Placez-la dans un fichier « use server » et enveloppez-la dans withAction",
      );
    }
    ts.forEachChild(node, findInline);
  };
  findInline(source);

  if (!startsWithUseServer(source.statements)) return;

  for (const statement of source.statements) {
    const where = locate(path, source, statement);

    if (ts.isExportDeclaration(statement) || ts.isExportAssignment(statement)) {
      if (ts.isExportDeclaration(statement) && statement.isTypeOnly) continue;
      errors.push(`${where} : une action s'écrit « export const nom = withAction(…) », sans réexport`);
      continue;
    }
    if (!isExported(statement)) continue;
    if (ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement)) continue;
    if (!ts.isVariableStatement(statement)) {
      errors.push(`${where} : toute fonction exportée d'un fichier « use server » doit passer par withAction`);
      continue;
    }

    for (const declaration of statement.declarationList.declarations) {
      const call = wrapperCall(source, declaration, "withAction", actionHandler);
      if (!call) {
        errors.push(`${where} : ${declaration.name.getText()} n'est pas enveloppée dans withAction (importé de ${actionHandler})`);
        continue;
      }
      const key = readString(call.arguments[0], "action");
      if (key === null) {
        errors.push(`${where} : withAction doit recevoir action: "<nom>", écrit en toutes lettres`);
        continue;
      }
      seen.add(key);
      if (!Object.hasOwn(serverActions, key)) {
        errors.push(`${where} : « ${key} » n'est pas déclarée dans serverActions (${policyFile})`);
      }
    }
  }
}

/** Appels de garde attendus (`await …`) dans la fonction exportée par défaut. */
function guardCalls(source) {
  const component = source.statements.find(
    (statement) => ts.isFunctionDeclaration(statement) && hasModifier(statement, ts.SyntaxKind.DefaultKeyword),
  );
  const calls = [];
  const visit = (node) => {
    // Une garde appelée dans une fonction imbriquée ne protège pas le rendu.
    if (ts.isFunctionLike(node)) return;
    if (ts.isAwaitExpression(node) && ts.isCallExpression(node.expression)) {
      const callee = node.expression.expression;
      if (ts.isIdentifier(callee) && Object.hasOwn(guardModules, callee.text)) {
        if (isImported(source, callee.text, guardModules[callee.text])) {
          const [first] = node.expression.arguments;
          calls.push({ name: callee.text, area: first && ts.isStringLiteralLike(first) ? first.text : null });
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  if (component?.body) ts.forEachChild(component.body, visit);
  return calls;
}

function protects(call, area, privateAreas) {
  if (call.name === "guardPage") return call.area === area;
  if (call.name === "requireUser") return !privateAreas[area].roles;
  return true;
}

function checkPrivateFiles(files, privateAreas, errors) {
  const areas = Object.keys(privateAreas);
  const withPage = new Set();
  const withLayout = new Set();
  const prefix = "src/app/[locale]/";

  for (const { path, code } of files) {
    const kind = /\/(page|layout)\.[jt]sx?$/.exec(path)?.[1];
    if (!kind || !path.startsWith(prefix)) continue;

    const directories = directoriesOf(path).slice(1);
    const url = urlOf(directories);
    const area = areas.find((candidate) => url === candidate || url.startsWith(`${candidate}/`));
    const inPrivateGroup = directories.some((part) => privateGroups.has(part));
    if (!area && !inPrivateGroup) continue;

    const calls = guardCalls(parse(path, code));

    if (area) {
      if (!calls.some((call) => protects(call, area, privateAreas))) {
        errors.push(`${path} : la zone privée « ${area} » exige « await guardPage("${area}", …) » dans ${kind}`);
      } else if (kind === "layout") {
        withLayout.add(area);
      }
      if (kind === "page") withPage.add(area);
    } else if (kind === "layout") {
      // Le layout d'un groupe privé est au-dessus de sa zone : sa garde dit laquelle.
      const guarded = calls.find((call) => call.name === "guardPage" && areas.includes(call.area));
      if (guarded) withLayout.add(guarded.area);
      else errors.push(`${path} : le layout d'un groupe privé doit appeler « await guardPage(<zone>, …) »`);
    } else {
      errors.push(`${path} : cette page est dans un groupe privé, mais « ${url} » n'est pas une zone de privateAreas (${policyFile})`);
    }
  }

  for (const area of areas) {
    if (!withPage.has(area)) errors.push(`${policyFile} : la zone privée « ${area} » ne contient aucune page`);
    if (!withLayout.has(area)) errors.push(`${policyFile} : la zone privée « ${area} » n'a aucun layout qui appelle sa garde`);
  }
}

/**
 * @param {{ path: string, code: string }[]} files  fichiers de src/, chemins avec « / »
 * @param {{ apiRoutes: object, serverActions: object, privateAreas: object }} policy
 * @returns {string[]} un message par problème trouvé.
 */
export function checkRoutes(files, { apiRoutes, serverActions, privateAreas }) {
  const errors = [];
  const routes = new Set();
  const actions = new Set();

  for (const file of files) {
    if (/^src\/app\/(?:.*\/)?route\.[jt]sx?$/.test(file.path)) checkRouteFile(file, apiRoutes, routes, errors);
    checkActions(file, serverActions, actions, errors);
  }
  checkPrivateFiles(files, privateAreas, errors);

  // Une entrée sans code derrière elle ouvrirait d'avance une porte à ce qui prendra ce nom.
  for (const key of Object.keys(apiRoutes)) {
    if (!routes.has(key)) errors.push(`${policyFile} : la route « ${key} » est déclarée mais n'existe pas`);
  }
  for (const key of Object.keys(serverActions)) {
    if (!actions.has(key)) errors.push(`${policyFile} : l'action « ${key} » est déclarée mais n'existe pas`);
  }
  return errors;
}

export function readProject(root) {
  return readdirSync(join(root, "src"), { recursive: true })
    .map((name) => String(name).replaceAll("\\", "/"))
    .filter((name) => /\.[jt]sx?$/.test(name) && !name.endsWith(".d.ts"))
    .map((name) => ({ path: `src/${name}`, code: readFileSync(join(root, "src", name), "utf8") }));
}

/** Charge le registre, écrit en TypeScript mais sans autre import que de types. */
export async function readPolicy(root) {
  const { outputText } = ts.transpileModule(readFileSync(join(root, policyFile), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return import(/* @vite-ignore */ `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
}

async function main() {
  const flag = process.argv.indexOf("--root");
  const root = flag === -1 ? fileURLToPath(new URL("..", import.meta.url)) : resolve(process.argv[flag + 1] ?? "");

  const policy = await readPolicy(root);
  const errors = checkRoutes(readProject(root), policy);
  if (errors.length > 0) {
    console.error(`check:routes : ${errors.length} problème(s)\n${errors.map((error) => `  - ${error}`).join("\n")}`);
    process.exit(1);
  }

  const count = (registry) => Object.keys(registry).length;
  console.log(
    `check:routes : ${count(policy.apiRoutes)} route(s) d'API, ${count(policy.serverActions)} action(s) serveur, ` +
      `${count(policy.privateAreas)} zone(s) privée(s), aucun problème.`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
