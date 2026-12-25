/**
 * La modération des signalements, contre le Supabase local : qui peut lire la file et décider, ce
 * que chaque décision fait vraiment (contenu, compteurs, photos, notifications, journal).
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";

import type { ReportAction, ReportTarget } from "@/constants/social";
import type { CurrentUser } from "@/lib/auth/current-user";
import { confirmIdentityAction, resolveReportAction } from "@/services/admin/actions";
import { getAdminOverview } from "@/services/admin/overview";
import { listReportQueue } from "@/services/admin/reports";

import { cleanup, closePool, PASSWORD, service, sql, type AppRole } from "../db/helpers/db";
import {
  auditOf,
  filesIn,
  person,
  requestAs,
  requestHeaders,
  statusOf,
  treeWithPhoto,
  type Incoming,
  type Person,
} from "../admin/helpers";

const incoming = vi.hoisted((): Incoming => ({ cookies: [], ip: "10.0.0.1" }));
const revalidateTag = vi.hoisted(() => vi.fn());

vi.mock("next/headers", () => ({
  headers: async () => requestHeaders(incoming),
  cookies: async () => ({ getAll: () => incoming.cookies, set: () => {}, delete: () => {} }),
}));
vi.mock("next/cache", () => ({ revalidateTag }));

const config = inject("supabase");

let planter: Person;
let awa: Person;
let moderator: Person;

const userOf = (who: Person, ...roles: AppRole[]): CurrentUser => ({
  id: who.id,
  email: who.email,
  roles: ["user", ...roles],
  status: "active",
});

function environment() {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", config.apiUrl);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", config.anonKey);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", config.serviceRoleKey);
  vi.stubEnv("IP_HASH_SALT", "sel-des-tests-d-integration");
}

beforeAll(async () => {
  environment();
  [planter, awa, moderator] = await Promise.all([person(), person(), person(["moderator"])]);
  // Supprimer un contenu redemande le mot de passe (tests/integration/admin/behaviors.test.ts).
  requestAs(incoming, moderator);
  expect(await confirmIdentityAction({ password: PASSWORD })).toMatchObject({ ok: true });
});

beforeEach(async () => {
  environment();
  revalidateTag.mockClear();
  await sql("delete from public.rate_limits");
});

afterEach(async () => {
  const ids = [planter.id, awa.id, moderator.id];
  await sql("delete from public.plantations where user_id = any($1::uuid[])", [ids]);
  await sql("delete from public.reports where reporter_id = any($1::uuid[])", [ids]);
  await sql("delete from public.notifications where user_id = any($1::uuid[])", [ids]);
});

afterAll(async () => {
  await cleanup();
  await closePool();
});

async function commented(text = "Commentaire signalé") {
  const tree = await treeWithPhoto(planter.id, { status: "approved" });
  const { data, error } = await service.rpc("add_comment", {
    p_actor_id: planter.id,
    p_plantation_id: tree.id,
    p_content: `${text} ${tree.id}`,
  });
  if (error) throw error;
  return { tree, id: data };
}

async function reported(type: ReportTarget, id: string) {
  const { error } = await service.rpc("file_report", {
    p_actor_id: awa.id,
    p_target_type: type,
    p_target_id: id,
    p_reason: "shocking",
  });
  if (error) throw error;
}

async function decide(as: Person | null, type: ReportTarget, id: string, action: ReportAction, reason?: string) {
  requestAs(incoming, as);
  return resolveReportAction({ target_type: type, target_id: id, action, ...(reason ? { reason } : {}) });
}

const queueFor = async (id: string) => {
  requestAs(incoming, moderator);
  const queue = await listReportQueue(userOf(moderator, "moderator"), "fr");
  return queue.items.find((group) => group.targetId === id);
};

describe("la file des signalements", () => {
  it("montre le contenu signalé à la modération, et à personne d'autre", async () => {
    const { tree, id } = await commented();
    await reported("comment", id);
    await reported("plantation", tree.id);
    await reported("profile", planter.id);

    expect(await queueFor(id)).toMatchObject({
      targetType: "comment",
      reports: 1,
      reasons: ["shocking"],
      content: { type: "comment", visible: true, plantationId: tree.id, author: { id: planter.id } },
    });
    expect((await queueFor(tree.id))?.content).toMatchObject({ type: "plantation", published: true });
    expect((await queueFor(planter.id))?.content).toMatchObject({ type: "profile", active: true });

    requestAs(incoming, awa);
    await expect(listReportQueue(userOf(awa), "fr")).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("les décisions", () => {
  it("sont refusées à un visiteur et à un compte ordinaire", async () => {
    const { id } = await commented();
    await reported("comment", id);

    for (const who of [null, awa]) {
      expect(await decide(who, "comment", id, "removed")).toMatchObject({ ok: false });
    }
    expect(await queueFor(id)).toBeDefined();
  });

  it("masquent un commentaire, ferment le signalement et laissent une trace", async () => {
    const { id } = await commented();
    await reported("comment", id);

    expect(await decide(moderator, "comment", id, "hidden")).toEqual({ ok: true, data: null });

    expect(await sql("select status from public.comments where id = $1", [id])).toEqual([{ status: "hidden" }]);
    expect(await queueFor(id)).toBeUndefined();
    expect(await auditOf("report.hidden", id)).toEqual([
      expect.objectContaining({ actor_id: moderator.id, metadata: expect.objectContaining({ target: "comment", closed: 1 }) }),
    ]);
    expect(revalidateTag).toHaveBeenCalled();
    expect(await decide(moderator, "comment", id, "hidden")).toMatchObject({ ok: false, error: { code: "CONFLICT" } });

    requestAs(incoming, moderator);
    const overview = await getAdminOverview(userOf(moderator, "moderator"));
    expect(overview.latest.map((action) => action.kind)).toContain("report_hidden");
  });

  it("classent sans suite sans rien changer au contenu ni aux pages", async () => {
    const { id } = await commented();
    await reported("comment", id);

    expect(await decide(moderator, "comment", id, "dismissed")).toEqual({ ok: true, data: null });
    expect(await sql("select status from public.comments where id = $1", [id])).toEqual([{ status: "visible" }]);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("ne suppriment un arbre qu'avec un motif, et emportent alors ses photos", async () => {
    const { tree } = await commented();
    await reported("plantation", tree.id);

    expect(await decide(moderator, "plantation", tree.id, "removed")).toMatchObject({
      ok: false,
      error: { code: "VALIDATION_FAILED" },
    });
    expect(await statusOf(tree.id)).toBe("approved");

    expect(await decide(moderator, "plantation", tree.id, "removed", "Photo prise sur Internet.")).toEqual({
      ok: true,
      data: null,
    });
    expect(await statusOf(tree.id)).toBeUndefined();
    expect(await filesIn("plantation-pending", planter.id, tree.id)).toEqual([]);
    expect(await sql("select type from public.notifications where user_id = $1", [planter.id])).toEqual([
      { type: "plantation.removed" },
    ]);
    expect(await sql("select status, resolution from public.reports where target_id = $1", [tree.id])).toEqual([
      { status: "resolved", resolution: "removed" },
    ]);
  });
});
