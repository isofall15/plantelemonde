// @vitest-environment node
// Le contrôle des points d'entrée : ce qu'il accepte, et surtout ce qu'il refuse.
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { checkRoutes, readPolicy, readProject } from "../../scripts/check-routes.mjs";

const root = process.cwd();
const rateLimit = { max: 5, windowSeconds: 60 };
const nothing = { apiRoutes: {}, serverActions: {}, privateAreas: {} };

const route = (body: string) => ({
  path: "src/app/api/plantations/[id]/route.ts",
  code: `import { withApi } from "@/lib/security/api-handler";\n${body}`,
});
const declared = { ...nothing, apiRoutes: { "PATCH /api/plantations/[id]": { auth: "user", rateLimit } } };
const good = route(
  `export const dynamic = "force-dynamic";
   export const PATCH = withApi({ route: "PATCH /api/plantations/[id]" }, async () => ({ data: null }));`,
);

describe("routes d'API", () => {
  it("accepte une route déclarée et enveloppée dans withApi", () => {
    expect(checkRoutes([good], declared)).toEqual([]);
  });

  it("échoue sur une route qui n'est pas déclarée", () => {
    expect(checkRoutes([good], nothing)).toEqual([
      expect.stringContaining("« PATCH /api/plantations/[id] » n'est pas déclarée dans apiRoutes"),
    ]);
  });

  it.each([
    ["une fonction nue", "export async function PATCH() { return new Response(); }", "n'est pas enveloppée dans withApi"],
    ["une constante sans enveloppe", "export const PATCH = async () => new Response();", "n'est pas enveloppée dans withApi"],
    ["une autre enveloppe", "export const PATCH = autre(() => null);", "n'est pas enveloppée dans withApi"],
    ["un réexport", 'export { PATCH } from "./handler";', "sans réexport"],
    ["un export par défaut", "export default {};", "sans réexport"],
    ["une déstructuration", "export const { PATCH } = handlers;", "pas par déstructuration"],
    ["la clé d'une autre route", 'export const PATCH = withApi({ route: "GET /api/public" }, h);', 'doit recevoir route: "PATCH /api/plantations/[id]"'],
    ["une clé calculée", "export const PATCH = withApi({ route: cle }, h);", "(lu : rien)"],
  ])("échoue sur %s", (_name, body, message) => {
    expect(checkRoutes([route(body)], declared).join("\n")).toContain(message);
  });

  it("ne se laisse pas tromper par une fonction locale nommée withApi", () => {
    const fake = {
      path: good.path,
      code: `const withApi = (o, h) => h;
             export const PATCH = withApi({ route: "PATCH /api/plantations/[id]" }, () => new Response());`,
    };

    expect(checkRoutes([fake], declared).join("\n")).toContain("n'est pas enveloppée dans withApi");
  });

  it("contrôle aussi une route placée hors de /api", () => {
    const callback = {
      path: "src/app/[locale]/retour/route.ts",
      code: "export async function GET() { return new Response(); }",
    };

    expect(checkRoutes([callback], nothing).join("\n")).toContain("n'est pas enveloppée dans withApi");
  });

  it("laisse passer un réexport de type", () => {
    const typed = route(
      `export type { Body } from "./types";
       export const PATCH = withApi({ route: "PATCH /api/plantations/[id]" }, h);`,
    );

    expect(checkRoutes([typed], declared)).toEqual([]);
  });

  it("échoue sur une entrée du registre qui ne correspond à aucune route", () => {
    expect(checkRoutes([], declared)).toEqual([
      expect.stringContaining("la route « PATCH /api/plantations/[id] » est déclarée mais n'existe pas"),
    ]);
  });
});

describe("webhooks", () => {
  const hook = (directory: string, options: string) => ({
    path: `src/app/api/${directory}/route.ts`,
    code: `import { withApi } from "@/lib/security/api-handler";
           export const POST = withApi({ route: "POST /api/${directory}"${options} }, h);`,
  });
  const policy = (directory: string) => ({
    ...nothing,
    apiRoutes: { [`POST /api/${directory}`]: { auth: "webhook", rateLimit } },
  });

  it("accepte un webhook sous /api/webhooks/ qui vérifie sa signature", () => {
    expect(checkRoutes([hook("webhooks/saspay", ", verifySignature")], policy("webhooks/saspay"))).toEqual([]);
  });

  it("échoue sur un webhook sans vérification de signature", () => {
    expect(checkRoutes([hook("webhooks/saspay", "")], policy("webhooks/saspay"))).toEqual([
      expect.stringContaining("doit vérifier la signature"),
    ]);
  });

  it("échoue sur l'exception « webhook » hors de /api/webhooks/", () => {
    expect(checkRoutes([hook("dons", ", verifySignature: ok")], policy("dons"))).toEqual([
      expect.stringContaining("n'est permise que sous /api/webhooks/"),
    ]);
  });
});

describe("tâches planifiées", () => {
  const job = (directory: string) => ({
    path: `src/app/api/${directory}/route.ts`,
    code: `import { withApi } from "@/lib/security/api-handler";
           export const dynamic = "force-dynamic";
           export const GET = withApi({ route: "GET /api/${directory}" }, h);`,
  });
  const policy = (directory: string) => ({
    ...nothing,
    apiRoutes: { [`GET /api/${directory}`]: { auth: "cron", rateLimit } },
  });

  it("accepte l'exception « cron » sous /api/cron/", () => {
    expect(checkRoutes([job("cron/subscriptions")], policy("cron/subscriptions"))).toEqual([]);
  });

  it("échoue sur l'exception « cron » ailleurs", () => {
    expect(checkRoutes([job("boutiques")], policy("boutiques"))).toEqual([
      expect.stringContaining("n'est permise que sous /api/cron/"),
    ]);
  });
});

describe("actions serveur", () => {
  const actions = (body: string) => ({
    path: "src/services/profile/actions.ts",
    code: `"use server";\nimport { withAction } from "@/lib/security/action-handler";\n${body}`,
  });
  const policy = { ...nothing, serverActions: { "profile.update": { auth: "user", rateLimit } } };
  const wrapped = 'export const update = withAction({ action: "profile.update", schema }, h);';

  it("accepte une action déclarée et enveloppée dans withAction", () => {
    expect(checkRoutes([actions(`export type Input = string;\nexport interface Row {}\n${wrapped}`)], policy)).toEqual([]);
  });

  it("échoue sur une action qui n'est pas déclarée", () => {
    expect(checkRoutes([actions(wrapped)], nothing)).toEqual([
      expect.stringContaining("« profile.update » n'est pas déclarée dans serverActions"),
    ]);
  });

  it.each([
    ["une fonction nue", "export async function update() {}", "doit passer par withAction"],
    ["une constante sans enveloppe", "export const update = async () => null;", "update n'est pas enveloppée dans withAction"],
    ["un réexport", 'export { update } from "./autre";', "sans réexport"],
    ["un nom calculé", "export const update = withAction({ action: nom, schema }, h);", "écrit en toutes lettres"],
  ])("échoue sur %s", (_name, body, message) => {
    expect(checkRoutes([actions(`${wrapped}\n${body}`)], policy).join("\n")).toContain(message);
  });

  it.each([
    ["dans une fonction", 'export default function Page() { async function save() { "use server"; } return null; }'],
    ["dans une fléchée", 'const save = async () => { "use server"; };'],
  ])("échoue sur une action déclarée en ligne, %s", (_name, code) => {
    const page = { path: "src/app/[locale]/contact/page.tsx", code };

    expect(checkRoutes([page], nothing)).toEqual([expect.stringContaining("action serveur déclarée en ligne")]);
  });

  it("ne confond pas la directive avec le même texte écrit ailleurs", () => {
    const file = { path: "src/lib/notes.ts", code: 'export const note = "use server";' };

    expect(checkRoutes([file], nothing)).toEqual([]);
  });

  it("échoue sur une entrée du registre qui ne correspond à aucune action", () => {
    expect(checkRoutes([], policy)).toEqual([
      expect.stringContaining("l'action « profile.update » est déclarée mais n'existe pas"),
    ]);
  });
});

describe("zones privées", () => {
  const areas = {
    "/admin": { auth: "user", roles: ["moderator"] },
    "/planter": { auth: "user" },
  };
  const policy = { ...nothing, privateAreas: areas };

  const guarded = (path: string, call: string, imported = "guardPage", module = "page-guard") => ({
    path: `src/app/[locale]/${path}`,
    code: `import { ${imported} } from "@/lib/auth/${module}";
           export default async function Component() { ${call}; return null; }`,
  });
  const guardOf = (path: string, area: string) => guarded(path, `await guardPage("${area}", "fr")`);

  const complete = [
    guardOf("(admin)/layout.tsx", "/admin"),
    guardOf("(admin)/admin/page.tsx", "/admin"),
    guardOf("planter/layout.tsx", "/planter"),
    guardOf("planter/page.tsx", "/planter"),
  ];
  const replacing = (file: { path: string; code: string }) => [
    ...complete.filter(({ path }) => path !== file.path),
    file,
  ];

  it("accepte des layouts et des pages qui appellent leur garde", () => {
    expect(checkRoutes(complete, policy)).toEqual([]);
  });

  it("ignore les pages publiques", () => {
    const home = { path: "src/app/[locale]/page.tsx", code: "export default function Home() { return null; }" };

    expect(checkRoutes([...complete, home], policy)).toEqual([]);
  });

  it.each([
    ["sans aucune garde", { path: "src/app/[locale]/admin/dons/page.tsx", code: "export default function P() { return null; }" }],
    ["avec la garde d'une autre zone", guardOf("(admin)/admin/dons/page.tsx", "/planter")],
    ["avec une garde sans await", guarded("(admin)/admin/dons/page.tsx", 'guardPage("/admin", "fr")')],
    ["avec une garde dans une fonction imbriquée", guarded("(admin)/admin/dons/page.tsx", 'const later = async () => { await guardPage("/admin", "fr") }')],
    ["avec une fonction du même nom venue d'ailleurs", guarded("(admin)/admin/dons/page.tsx", 'await guardPage("/admin", "fr")', "guardPage", "faux")],
    ["avec requireUser dans une zone réservée à des rôles", guarded("(admin)/admin/dons/page.tsx", "await requireUser()", "requireUser", "guards")],
    ["sans fonction exportée par défaut", { path: "src/app/[locale]/admin/dons/page.tsx", code: "const Page = () => null; export default Page;" }],
  ])("échoue sur une page privée %s", (_name, file) => {
    expect(checkRoutes([...complete, file], policy).join("\n")).toContain('exige « await guardPage("/admin", …) » dans page');
  });

  it.each([
    ["requireUser dans une zone sans rôle", guarded("planter/arbre/page.tsx", "await requireUser()", "requireUser", "guards")],
    ["requireRole dans une zone à rôles", guarded("(admin)/admin/dons/page.tsx", 'await requireRole(["moderator"])', "requireRole", "guards")],
    ["requireStaff dans une zone à rôles", guarded("(admin)/admin/dons/page.tsx", "await requireStaff()", "requireStaff", "guards")],
  ])("accepte %s", (_name, file) => {
    expect(checkRoutes([...complete, file], policy)).toEqual([]);
  });

  it("échoue sur un layout de zone qui ne garde rien", () => {
    const open = { path: "src/app/[locale]/planter/layout.tsx", code: "export default function L({ children }) { return children; }" };

    const errors = checkRoutes(replacing(open), policy).join("\n");

    expect(errors).toContain('exige « await guardPage("/planter", …) » dans layout');
    expect(errors).toContain("la zone privée « /planter » n'a aucun layout qui appelle sa garde");
  });

  it("échoue sur un layout de groupe privé qui ne garde rien", () => {
    const open = { path: "src/app/[locale]/(admin)/layout.tsx", code: "export default function L({ children }) { return children; }" };

    expect(checkRoutes(replacing(open), policy).join("\n")).toContain("le layout d'un groupe privé doit appeler");
  });

  it("échoue sur une page placée dans un groupe privé sans zone déclarée", () => {
    const stray = guardOf("(private)/reglages/page.tsx", "/admin");

    expect(checkRoutes([...complete, stray], policy)).toEqual([
      expect.stringContaining("« /reglages » n'est pas une zone de privateAreas"),
    ]);
  });

  it("échoue sur une zone déclarée qui ne contient aucune page", () => {
    const withoutPage = complete.filter(({ path }) => path !== "src/app/[locale]/planter/page.tsx");

    expect(checkRoutes(withoutPage, policy)).toEqual([expect.stringContaining("« /planter » ne contient aucune page")]);
  });
});

describe("le projet", () => {
  it("passe le contrôle tel qu'il est", async () => {
    expect(checkRoutes(readProject(root), await readPolicy(root))).toEqual([]);
  });

  describe("en ligne de commande", () => {
    let directory = "";

    afterEach(() => {
      if (directory) rmSync(directory, { recursive: true, force: true });
    });

    it("sort en erreur dès qu'une route non déclarée apparaît", () => {
      // Une copie jetable de src/, à laquelle on ajoute une route oubliée.
      directory = mkdtempSync(join(tmpdir(), "check-routes-"));
      cpSync(join(root, "src"), join(directory, "src"), { recursive: true });
      mkdirSync(join(directory, "src/app/api/oubliee"), { recursive: true });
      writeFileSync(
        join(directory, "src/app/api/oubliee/route.ts"),
        'import { withApi } from "@/lib/security/api-handler";\n' +
          'export const GET = withApi({ route: "GET /api/oubliee" }, async () => ({ data: null }));\n',
      );

      const run = () =>
        execFileSync(process.execPath, ["scripts/check-routes.mjs", "--root", directory], {
          cwd: root,
          encoding: "utf8",
          stdio: "pipe",
        });

      expect(run).toThrow(/« GET \/api\/oubliee » n'est pas déclarée dans apiRoutes/);
      // Copie de src/ et lancement d'un processus : 1 s seul, plus de 5 s quand toute la suite tourne.
    }, 30_000);
  });
});
