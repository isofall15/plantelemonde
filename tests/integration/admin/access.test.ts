/**
 * Matrice rôle × porte de l'administration, avec de vraies sessions contre le Supabase local : les
 * deux zones de pages, les quatre décisions de modération, la suppression, les comptes et les rôles.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";

import { guardPage } from "@/lib/auth/page-guard";
import {
  confirmIdentityAction,
  grantRoleAction,
  reactivateAccountAction,
  removePlantationAction,
  revokeRoleAction,
  suspendAccountAction,
} from "@/services/admin/actions";

import { cleanup, closePool, createUser, PASSWORD, sql, type AppRole } from "../db/helpers/db";
import {
  decide,
  person,
  requestAs,
  requestHeaders,
  seenAt,
  statusOf,
  treeWithPhoto,
  type Incoming,
  type Person,
} from "./helpers";

const incoming = vi.hoisted((): Incoming => ({ cookies: [], ip: "10.0.0.1" }));

vi.mock("next/headers", () => ({
  headers: async () => requestHeaders(incoming),
  cookies: async () => ({
    getAll: () => incoming.cookies,
    set: () => {},
    delete: () => {},
  }),
}));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));

const config = inject("supabase");

const roles = ["anonyme", "user", "planter", "seller", "moderator", "admin", "superadmin"] as const;
type Role = (typeof roles)[number];

const everyone: readonly Role[] = roles;
const staff: readonly Role[] = ["moderator", "admin", "superadmin"];
const admins: readonly Role[] = ["admin", "superadmin"];
const superadmins: readonly Role[] = ["superadmin"];

const people = {} as Record<Role, Person | null>;
let author: string;

async function userWith(...granted: AppRole[]): Promise<string> {
  const { id } = await createUser();
  for (const role of granted) await sql("insert into public.user_roles (user_id, role) values ($1, $2)", [id, role]);
  return id;
}

async function holds(id: string, role: AppRole): Promise<boolean> {
  return (await sql("select 1 from public.user_roles where user_id = $1 and role = $2", [id, role])).length > 0;
}

async function profileStatus(id: string): Promise<string> {
  return (await sql<{ status: string }>("select status from public.profiles where id = $1", [id]))[0]!.status;
}

/** Ce qu'une porte a répondu : `ok`, ou le code du refus. */
type Door = {
  name: string;
  allowed: readonly Role[];
  /** Prépare une cible neuve, tente l'action en tant que `role`, et dit ce qui s'est passé. */
  attempt: (who: Person | null) => Promise<{ outcome: string; changed: boolean }>;
};

async function pageOutcome(area: "/admin" | "/admin/utilisateurs", who: Person | null): Promise<string> {
  requestAs(incoming, who);
  try {
    await guardPage(area, "fr");
    return "ok";
  } catch (error) {
    const digest = (error as { digest?: string }).digest ?? "";
    if (digest.startsWith("NEXT_REDIRECT")) return "UNAUTHENTICATED";
    if (digest === "NEXT_HTTP_ERROR_FALLBACK;404") return "FORBIDDEN";
    throw error;
  }
}

function decision(action: string, extra: object, outcome: string): Door {
  return {
    name: `décision « ${action} »`,
    allowed: staff,
    attempt: async (who) => {
      const { id } = await treeWithPhoto(author);
      const answer = await decide(incoming, who, id, { action, ...extra });
      return { outcome: answer.code ?? "ok", changed: (await statusOf(id)) === outcome };
    },
  };
}

type ActionAnswer = { ok: true } | { ok: false; error: { code: string } };
const outcomeOf = (result: ActionAnswer) => (result.ok ? "ok" : result.error.code);

function accountDoor(
  name: string,
  allowed: readonly Role[],
  prepare: () => Promise<string>,
  act: (id: string) => Promise<ActionAnswer>,
  changed: (id: string) => Promise<boolean>,
): Door {
  return {
    name,
    allowed,
    attempt: async (who) => {
      const id = await prepare();
      requestAs(incoming, who);
      const outcome = outcomeOf(await act(id));
      return { outcome, changed: await changed(id) };
    },
  };
}

const reason = "Essai de la matrice";

const doors: Door[] = [
  {
    name: "pages /admin",
    allowed: staff,
    attempt: async (who) => {
      const outcome = await pageOutcome("/admin", who);
      return { outcome, changed: outcome === "ok" };
    },
  },
  {
    name: "pages /admin/utilisateurs",
    allowed: admins,
    attempt: async (who) => {
      const outcome = await pageOutcome("/admin/utilisateurs", who);
      return { outcome, changed: outcome === "ok" };
    },
  },
  decision("approve", {}, "approved"),
  decision("reject", { reason }, "rejected"),
  decision("request_correction", { message: reason }, "rejected"),
  decision("flag", {}, "flagged"),
  {
    name: "supprimer une publication",
    allowed: staff,
    attempt: async (who) => {
      const { id } = await treeWithPhoto(author);
      const seen_at = await seenAt(id);
      requestAs(incoming, who);
      const outcome = outcomeOf(await removePlantationAction({ id, seen_at, reason, confirm: true }));
      return { outcome, changed: (await statusOf(id)) === undefined };
    },
  },
  accountDoor(
    "suspendre un compte",
    admins,
    () => userWith(),
    (id) => suspendAccountAction({ id, reason }),
    async (id) => (await profileStatus(id)) === "suspended",
  ),
  accountDoor(
    "réactiver un compte",
    admins,
    async () => {
      const id = await userWith();
      await sql("update public.profiles set status = 'suspended' where id = $1", [id]);
      return id;
    },
    (id) => reactivateAccountAction({ id, reason }),
    async (id) => (await profileStatus(id)) === "active",
  ),
  accountDoor(
    "suspendre un modérateur",
    admins,
    () => userWith("moderator"),
    (id) => suspendAccountAction({ id, reason }),
    async (id) => (await profileStatus(id)) === "suspended",
  ),
  accountDoor(
    "suspendre un administrateur",
    superadmins,
    () => userWith("admin"),
    (id) => suspendAccountAction({ id, reason }),
    async (id) => (await profileStatus(id)) === "suspended",
  ),
  accountDoor(
    "suspendre un superadministrateur",
    [],
    () => userWith("superadmin"),
    (id) => suspendAccountAction({ id, reason }),
    async (id) => (await profileStatus(id)) === "suspended",
  ),
  accountDoor(
    "donner « moderator »",
    admins,
    () => userWith(),
    (id) => grantRoleAction({ id, role: "moderator" }),
    (id) => holds(id, "moderator"),
  ),
  accountDoor(
    "donner « admin »",
    superadmins,
    () => userWith(),
    (id) => grantRoleAction({ id, role: "admin" }),
    (id) => holds(id, "admin"),
  ),
  accountDoor(
    "donner « superadmin »",
    superadmins,
    () => userWith(),
    (id) => grantRoleAction({ id, role: "superadmin" }),
    (id) => holds(id, "superadmin"),
  ),
  accountDoor(
    "retirer « moderator »",
    admins,
    () => userWith("moderator"),
    (id) => revokeRoleAction({ id, role: "moderator" }),
    async (id) => !(await holds(id, "moderator")),
  ),
  accountDoor(
    "retirer « admin »",
    superadmins,
    () => userWith("admin"),
    (id) => revokeRoleAction({ id, role: "admin" }),
    async (id) => !(await holds(id, "admin")),
  ),
  accountDoor(
    "retirer « moderator » à un superadministrateur",
    superadmins,
    () => userWith("moderator", "superadmin"),
    (id) => revokeRoleAction({ id, role: "moderator" }),
    async (id) => !(await holds(id, "moderator")),
  ),
];

beforeAll(async () => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", config.apiUrl);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", config.anonKey);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", config.serviceRoleKey);
  vi.stubEnv("IP_HASH_SALT", `sel-${randomUUID()}`);
  vi.stubEnv("VERCEL", "1");

  people.anonyme = null;
  people.user = await person();
  people.planter = await person(["planter"]);
  people.seller = await person(["seller"]);
  people.moderator = await person(["moderator"]);
  people.admin = await person(["admin"]);
  people.superadmin = await person(["superadmin"]);
  author = await userWith();

  // Les gestes sensibles redemandent le mot de passe (matrix.test.ts le vérifie) : ici, il est donné.
  for (const role of staff) {
    requestAs(incoming, people[role]);
    expect(await confirmIdentityAction({ password: PASSWORD })).toMatchObject({ ok: true });
  }
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await cleanup();
  await sql("select public.rebuild_stats()");
  await closePool();
});

describe.each(doors)("$name", ({ allowed, attempt }) => {
  it.each(everyone)("%s", async (role) => {
    const { outcome, changed } = await attempt(people[role]);

    if (allowed.includes(role)) {
      expect({ outcome, changed }).toEqual({ outcome: "ok", changed: true });
    } else {
      expect({ outcome, changed }).toEqual({
        outcome: role === "anonyme" ? "UNAUTHENTICATED" : "FORBIDDEN",
        changed: false,
      });
    }
  });
});

describe("accès refusés au journal", () => {
  const refusalsOf = (actor: string) =>
    sql<{ scope: string }>(
      "select metadata ->> 'scope' as scope from public.audit_logs where action = 'admin.access_denied' and actor_id = $1 order by id",
      [actor],
    );

  it("une page refusée est inscrite, avec la personne et la zone visée", async () => {
    const curious = await person();

    expect(await pageOutcome("/admin", curious)).toBe("FORBIDDEN");

    expect(await refusalsOf(curious.id)).toEqual([{ scope: "/admin" }]);
  });

  it("une décision refusée est inscrite, avec la route visée", async () => {
    const curious = await person();
    const { id } = await treeWithPhoto(author);

    expect((await decide(incoming, curious, id, { action: "approve" })).status).toBe(403);

    expect(await refusalsOf(curious.id)).toEqual([{ scope: "POST /api/plantations/[id]/moderation" }]);
  });

  it("une action refusée est inscrite, avec son nom", async () => {
    const moderator = await person(["moderator"]);
    requestAs(incoming, moderator);

    expect((await suspendAccountAction({ id: author, reason })).ok).toBe(false);

    expect(await refusalsOf(moderator.id)).toEqual([{ scope: "admin.suspendAccount" }]);
  });

  it("une personne qui insiste ne remplit pas le journal", async () => {
    const stubborn = await person();

    for (let attempt = 0; attempt < 25; attempt++) await pageOutcome("/admin", stubborn);

    expect(await refusalsOf(stubborn.id)).toHaveLength(20);
  });

  it("un accès permis n'inscrit rien", async () => {
    const moderator = await person(["moderator"]);

    expect(await pageOutcome("/admin", moderator)).toBe("ok");

    expect(await refusalsOf(moderator.id)).toEqual([]);
  });
});
