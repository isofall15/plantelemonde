/** Le script du premier superadministrateur, contre le Supabase local. */
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";

import { afterAll, describe, expect, it } from "vitest";

import { grantSuperadmin } from "@/scripts/create-superadmin";

import { cleanup, closePool, createUser, service, sql, trackUser } from "../db/helpers/db";
import { auditOf } from "./helpers";

afterAll(async () => {
  await cleanup();
  await closePool();
});

const rolesOf = async (id: string) =>
  (await sql<{ role: string }>("select role from public.user_roles where user_id = $1 order by role", [id])).map(
    (row) => row.role,
  );

describe("create-superadmin", () => {
  it("donne le rôle à un compte confirmé, et l'inscrit au journal", async () => {
    const { id, email } = await createUser();

    expect(await grantSuperadmin(service, email)).toBe("granted");

    expect(await rolesOf(id)).toEqual(["user", "superadmin"]);
    expect(await auditOf("role.grant", id)).toEqual([
      { actor_id: null, metadata: { role: "superadmin", via: "create-superadmin" } },
    ]);
  });

  it("se relance sans effet", async () => {
    const { id, email } = await createUser();
    await grantSuperadmin(service, email);

    expect(await grantSuperadmin(service, email)).toBe("already");

    expect(await auditOf("role.grant", id)).toHaveLength(1);
  });

  it("ne fait rien pour une adresse inconnue", async () => {
    expect(await grantSuperadmin(service, `${randomUUID()}@plantelemonde.test`)).toBe("unknown_account");
  });

  it("refuse un compte dont l'adresse n'est pas confirmée", async () => {
    const email = `test-${randomUUID()}@plantelemonde.test`;
    const created = await service.auth.admin.createUser({ email, password: "Arbre2026test" });
    if (created.error) throw created.error;
    trackUser(created.data.user.id);

    expect(await grantSuperadmin(service, email)).toBe("unconfirmed");

    expect(await rolesOf(created.data.user.id)).not.toContain("superadmin");
  });

  it("refuse un compte suspendu", async () => {
    const { id, email } = await createUser();
    await sql("update public.profiles set status = 'suspended' where id = $1", [id]);

    expect(await grantSuperadmin(service, email)).toBe("suspended");

    expect(await rolesOf(id)).not.toContain("superadmin");
  });

  it("se lance tel quel avec Node, et explique comment s'en servir", async () => {
    const run = promisify(execFile)(process.execPath, ["src/scripts/create-superadmin.ts"], {
      env: { NODE_ENV: "test" },
    });

    await expect(run).rejects.toMatchObject({ code: 2, stderr: expect.stringContaining("Usage") });
  });
});
