/**
 * Matrice rôle × porte de TOUTE l'administration, avec de vraies sessions contre le Supabase local.
 * La liste des portes vient de route-policy.ts : une route, une action ou une zone réservée ajoutée
 * sans scénario ici fait échouer le premier essai.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";

import * as subscriptionsExport from "@/app/api/admin/exports/subscriptions/route";
import * as donationsExport from "@/app/api/admin/exports/donations/route";
import * as plantationsExport from "@/app/api/admin/exports/plantations/route";
import * as transactionsExport from "@/app/api/admin/exports/transactions/route";
import * as partnerLogo from "@/app/api/admin/partners/[id]/logo/route";
import * as plantationModeration from "@/app/api/plantations/[id]/moderation/route";
import { guardPage } from "@/lib/auth/page-guard";
import {
  apiRoutes,
  privateAreas,
  serverActions,
  type AccessRule,
  type PrivateArea,
} from "@/lib/security/route-policy";
import * as moderationActions from "@/services/admin/actions";
import * as contentActions from "@/services/admin/content-actions";

import { cleanup, closePool, PASSWORD, type AppRole } from "../db/helpers/db";
import { person, requestAs, requestHeaders, type Incoming, type Person } from "./helpers";

const incoming = vi.hoisted((): Incoming => ({ cookies: [], ip: "10.0.0.1" }));

vi.mock("next/headers", () => ({
  headers: async () => requestHeaders(incoming),
  cookies: async () => ({
    getAll: () => incoming.cookies,
    set: () => {},
    delete: () => {},
  }),
}));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn(), unstable_cache: <T,>(read: T) => read }));

const config = inject("supabase");

const roles = ["anonyme", "user", "planter", "seller", "moderator", "admin", "superadmin"] as const;
type Role = (typeof roles)[number];
const privileged = ["moderator", "admin", "superadmin"] as const;

type ActionAnswer = { ok: true } | { ok: false; error: { code: string } };
type Action = (input: unknown) => Promise<ActionAnswer>;

const actions: Record<string, Action> = {
  "admin.confirmIdentity": moderationActions.confirmIdentityAction,
  "admin.removePlantation": moderationActions.removePlantationAction,
  "admin.resolveReport": moderationActions.resolveReportAction,
  "admin.suspendAccount": moderationActions.suspendAccountAction,
  "admin.reactivateAccount": moderationActions.reactivateAccountAction,
  "admin.grantRole": moderationActions.grantRoleAction,
  "admin.revokeRole": moderationActions.revokeRoleAction,
  "admin.setPhotoVisibility": contentActions.setPhotoVisibilityAction,
  "admin.moderateComment": contentActions.moderateCommentAction,
  "admin.deleteComment": contentActions.deleteCommentAction,
  "admin.moderateShop": contentActions.moderateShopAction,
  "admin.verifyShop": contentActions.verifyShopAction,
  "admin.moderateProduct": contentActions.moderateProductAction,
  "admin.rejectProduct": contentActions.rejectProductAction,
  "admin.saveArticle": contentActions.saveArticleAction,
  "admin.deleteArticle": contentActions.deleteArticleAction,
  "admin.saveTeamMember": contentActions.saveTeamMemberAction,
  "admin.deleteTeamMember": contentActions.deleteTeamMemberAction,
  "admin.savePartner": contentActions.savePartnerAction,
  "admin.savePageSection": contentActions.savePageSectionAction,
  "admin.saveCategory": contentActions.saveCategoryAction,
  "admin.recordRefund": contentActions.recordRefundAction,
  "admin.saveSetting": contentActions.saveSettingAction,
};

type Handler = (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;

const routes: Record<string, { method: string; handler: Handler }> = {
  "POST /api/plantations/[id]/moderation": { method: "POST", handler: plantationModeration.POST as Handler },
  "PUT /api/admin/partners/[id]/logo": { method: "PUT", handler: partnerLogo.PUT as Handler },
  "POST /api/admin/exports/plantations": { method: "POST", handler: plantationsExport.POST as Handler },
  "POST /api/admin/exports/donations": { method: "POST", handler: donationsExport.POST as Handler },
  "POST /api/admin/exports/subscriptions": { method: "POST", handler: subscriptionsExport.POST as Handler },
  "POST /api/admin/exports/transactions": { method: "POST", handler: transactionsExport.POST as Handler },
};

/** Les portes réservées à des rôles, telles que le registre les déclare. */
function restricted(registry: Record<string, unknown>) {
  return Object.entries(registry as Record<string, AccessRule | { auth: "public" | "webhook" | "cron" }>).flatMap(
    ([name, rule]) =>
      rule.auth === "user" && rule.roles
        ? [{ name, allowed: rule.roles as readonly AppRole[], recentAuth: rule.recentAuth === true }]
        : [],
  );
}

const actionDoors = restricted(serverActions);
const routeDoors = restricted(apiRoutes);
const areaDoors = restricted(privateAreas);

const people = {} as Record<Role, Person | null>;

beforeAll(async () => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", config.apiUrl);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", config.anonKey);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", config.serviceRoleKey);
  vi.stubEnv("IP_HASH_SALT", `sel-${randomUUID()}`);
  vi.stubEnv("VERCEL", "1");
  people.anonyme = null;
  for (const role of roles.slice(1)) {
    const granted: AppRole[] = role === "anonyme" || role === "user" ? [] : [role as AppRole];
    people[role] = await person(granted);
  }
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await cleanup();
  await closePool();
});

async function callRoute(name: string, who: Person | null): Promise<string> {
  const { method, handler } = routes[name]!;
  requestAs(incoming, who);
  const headers = requestHeaders(incoming);
  headers.set("content-type", "application/json");
  const id = randomUUID();
  const url = `http://localhost:3000${name.split(" ")[1]!.replace("[id]", id)}`;
  const response = await handler(new Request(url, { method, headers, body: "{}" }), {
    params: Promise.resolve({ id }),
  });
  const answer = (await response.json()) as { error?: { code: string } };
  return answer.error?.code ?? "ok";
}

async function callAction(name: string, who: Person | null, input: unknown = {}): Promise<string> {
  requestAs(incoming, who);
  const result = await actions[name]!(input);
  return result.ok ? "ok" : result.error.code;
}

const refusals = ["UNAUTHENTICATED", "FORBIDDEN", "REAUTH_REQUIRED", "RATE_LIMITED", "INVALID_ORIGIN", "INTERNAL"];

function expectDoor(outcome: string, role: Role, allowed: readonly AppRole[], recentAuth: boolean): void {
  if (role === "anonyme") expect(outcome).toBe("UNAUTHENTICATED");
  else if (!allowed.includes(role as AppRole)) expect(outcome).toBe("FORBIDDEN");
  // Porte sensible, mot de passe pas encore confirmé.
  else if (recentAuth) expect(outcome).toBe("REAUTH_REQUIRED");
  else expect(refusals).not.toContain(outcome);
}

describe("aucune porte n'échappe à la matrice", () => {
  it("chaque action d'administration du registre a son scénario", () => {
    const declared = Object.keys(serverActions).filter((name) => name.startsWith("admin."));
    expect(actionDoors.map((door) => door.name).sort()).toEqual(declared.sort());
    expect(Object.keys(actions).sort()).toEqual(declared.sort());
  });

  it("chaque route réservée à des rôles a son scénario", () => {
    const administration = Object.keys(apiRoutes).filter((name) => name.includes("/api/admin/"));
    expect(routeDoors.map((door) => door.name)).toEqual(expect.arrayContaining(administration));
    expect(Object.keys(routes).sort()).toEqual(routeDoors.map((door) => door.name).sort());
  });

  it("chaque zone de l'administration est réservée à des rôles", () => {
    const declared = Object.keys(privateAreas).filter((area) => area === "/admin" || area.startsWith("/admin/"));
    expect(areaDoors.map((door) => door.name).sort()).toEqual(declared.sort());
  });
});

describe.each(roles)("en tant que %s", (role) => {
  it.each(actionDoors)("action $name", async ({ name, allowed, recentAuth }) => {
    expectDoor(await callAction(name, people[role]), role, allowed, recentAuth);
  });

  it.each(routeDoors)("route $name", async ({ name, allowed, recentAuth }) => {
    expectDoor(await callRoute(name, people[role]), role, allowed, recentAuth);
  });

  it.each(areaDoors)("zone $name", async ({ name, allowed }) => {
    requestAs(incoming, people[role]);
    let outcome = "ok";
    try {
      await guardPage(name as PrivateArea, "fr");
    } catch (error) {
      const digest = (error as { digest?: string }).digest ?? "";
      if (digest.startsWith("NEXT_REDIRECT")) outcome = "UNAUTHENTICATED";
      else if (digest === "NEXT_HTTP_ERROR_FALLBACK;404") outcome = "FORBIDDEN";
      else throw error;
    }
    expectDoor(outcome, role, allowed, false);
  });
});

describe("après confirmation du mot de passe", () => {
  beforeAll(async () => {
    for (const role of privileged) {
      expect(await callAction("admin.confirmIdentity", people[role], { password: PASSWORD })).toBe("ok");
    }
  });

  const sensitiveActions = actionDoors.filter((door) => door.recentAuth);
  const sensitiveRoutes = routeDoors.filter((door) => door.recentAuth);

  it.each(privileged)("les portes sensibles de %s s'ouvrent, celles des autres rôles non", async (role) => {
    for (const { name, allowed } of sensitiveActions) {
      const outcome = await callAction(name, people[role]);
      if (allowed.includes(role)) expect(refusals, name).not.toContain(outcome);
      else expect(outcome, name).toBe("FORBIDDEN");
    }
    for (const { name, allowed } of sensitiveRoutes) {
      const outcome = await callRoute(name, people[role]);
      if (allowed.includes(role)) expect(refusals, name).not.toContain(outcome);
      else expect(outcome, name).toBe("FORBIDDEN");
    }
  });
});
