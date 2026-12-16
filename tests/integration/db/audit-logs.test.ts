import { afterAll, describe, expect, it } from "vitest";

import { closePool, pool, service, sql } from "./helpers/db";

afterAll(closePool);

const write = async () => {
  const { data, error } = await service
    .from("audit_logs")
    .insert({ action: "test.immutabilite", entity: "test", metadata: { motif: "essai" } })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id;
};

const read = (id: number) =>
  sql("select action, entity, metadata from public.audit_logs where id = $1", [id]);

const intact = [{ action: "test.immutabilite", entity: "test", metadata: { motif: "essai" } }];

describe("audit_logs", () => {
  it("le serveur peut écrire", async () => {
    expect(await read(await write())).toEqual(intact);
  });

  it("le serveur ne peut pas modifier une ligne", async () => {
    const id = await write();
    const { error } = await service.from("audit_logs").update({ entity: "réécrit" }).eq("id", id);
    expect(error?.code).toBe("42501");
    expect(await read(id)).toEqual(intact);
  });

  it("le serveur ne peut pas supprimer une ligne", async () => {
    const id = await write();
    const { error } = await service.from("audit_logs").delete().eq("id", id);
    expect(error?.code).toBe("42501");
    expect(await read(id)).toEqual(intact);
  });

  // Le propriétaire de la base a tous les droits : c'est le déclencheur qui l'arrête.
  it.each([
    ["UPDATE", "update public.audit_logs set entity = 'réécrit' where id = $1", true],
    ["DELETE", "delete from public.audit_logs where id = $1", true],
    ["TRUNCATE", "truncate public.audit_logs", false],
  ])("le déclencheur refuse %s, même au propriétaire", async (_operation, statement, withId) => {
    const id = await write();
    const client = await pool.connect();
    try {
      await client.query("begin");
      await expect(client.query(statement, withId ? [id] : [])).rejects.toThrow(/immuable/);
    } finally {
      await client.query("rollback");
      client.release();
    }
    expect(await read(id)).toEqual(intact);
  });

  it.each([
    ["une action au format libre", { action: "DROP TABLE", entity: "test" }],
    ["une adresse IP en clair", { action: "test.ip", entity: "test", ip_hash: "41.82.10.3" }],
    ["des métadonnées démesurées", { action: "test.poids", entity: "test", metadata: { x: "a".repeat(20_000) } }],
  ])("refuse %s", async (_label, row) => {
    const { error } = await service.from("audit_logs").insert(row);
    expect(error?.code).toBe("23514");
  });
});
