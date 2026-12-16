import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";

import { afterAll, describe, expect, it } from "vitest";

import { anonClient, cleanup, closePool, createActor, service, sql } from "./helpers/db";

afterAll(async () => {
  await sql("delete from public.rate_limits where key like 'test:%'");
  await cleanup();
  await closePool();
});

const newKey = () => `test:${randomUUID()}`;

async function hit(key: string, max = 3, windowSeconds = 60, blockSeconds = 120) {
  const { data, error } = await service.rpc("check_rate_limit", {
    key,
    max,
    window_seconds: windowSeconds,
    block_seconds: blockSeconds,
  });
  if (error) throw new Error(`${error.code} ${error.message}`);
  return data[0]!;
}

describe("check_rate_limit", () => {
  it("laisse passer jusqu'au maximum, en donnant ce qui reste", async () => {
    const key = newKey();
    expect(await hit(key)).toEqual({ allowed: true, remaining: 2, retry_after_seconds: 0 });
    expect(await hit(key)).toEqual({ allowed: true, remaining: 1, retry_after_seconds: 0 });
    expect(await hit(key)).toEqual({ allowed: true, remaining: 0, retry_after_seconds: 0 });
  });

  it("bloque au-delà, pour la durée demandée", async () => {
    const key = newKey();
    for (let i = 0; i < 3; i += 1) await hit(key);
    const refused = await hit(key);
    expect(refused.allowed).toBe(false);
    expect(refused.remaining).toBe(0);
    expect(refused.retry_after_seconds).toBeGreaterThan(110);
    expect(refused.retry_after_seconds).toBeLessThanOrEqual(120);
  });

  it("insister pendant le blocage ne le prolonge pas", async () => {
    const key = newKey();
    for (let i = 0; i < 4; i += 1) await hit(key);
    const [before] = await sql("select blocked_until from public.rate_limits where key = $1", [key]);
    expect((await hit(key)).allowed).toBe(false);
    const [after] = await sql("select blocked_until from public.rate_limits where key = $1", [key]);
    expect(after).toEqual(before);
  });

  it("rouvre une fois le blocage passé", async () => {
    const key = newKey();
    expect((await hit(key, 1, 60, 1)).allowed).toBe(true);
    expect((await hit(key, 1, 60, 1)).allowed).toBe(false);
    await wait(1_200);
    expect((await hit(key, 1, 60, 1)).allowed).toBe(true);
  });

  it("sans durée de blocage, attend seulement la fin de la fenêtre", async () => {
    const key = newKey();
    expect((await hit(key, 1, 2, 0)).allowed).toBe(true);
    const refused = await hit(key, 1, 2, 0);
    expect(refused.allowed).toBe(false);
    expect(refused.retry_after_seconds).toBeGreaterThanOrEqual(1);
    expect(refused.retry_after_seconds).toBeLessThanOrEqual(2);
    await wait(2_200);
    expect((await hit(key, 1, 2, 0)).allowed).toBe(true);
  });

  it("compte chaque clé à part", async () => {
    const first = newKey();
    expect((await hit(first, 1)).allowed).toBe(true);
    expect((await hit(first, 1)).allowed).toBe(false);
    expect((await hit(newKey(), 1)).allowed).toBe(true);
  });

  it("ne laisse passer que le maximum quand les appels arrivent en même temps", async () => {
    const key = newKey();
    const results = await Promise.all(Array.from({ length: 30 }, () => hit(key, 5)));
    expect(results.filter((result) => result.allowed)).toHaveLength(5);
  });

  it.each([
    ["clé vide", { key: "", max: 3, window_seconds: 60, block_seconds: 0 }],
    ["clé démesurée", { key: "a".repeat(300), max: 3, window_seconds: 60, block_seconds: 0 }],
    ["maximum nul", { key: "test:x", max: 0, window_seconds: 60, block_seconds: 0 }],
    ["fenêtre nulle", { key: "test:x", max: 3, window_seconds: 0, block_seconds: 0 }],
    ["blocage négatif", { key: "test:x", max: 3, window_seconds: 60, block_seconds: -1 }],
  ])("refuse des paramètres invalides : %s", async (_label, params) => {
    const { error } = await service.rpc("check_rate_limit", params);
    expect(error?.code).toBe("22023");
  });
});

describe("accès", () => {
  const params = { key: "test:intrus", max: 3, window_seconds: 60, block_seconds: 0 };

  it("un visiteur ne peut pas l'appeler", async () => {
    const { error } = await anonClient().rpc("check_rate_limit", params);
    expect(error?.code).toBe("42501");
  });

  it.each([[[]], [["admin" as const]], [["superadmin" as const]]])(
    "un utilisateur connecté ne peut pas l'appeler, quels que soient ses rôles %j",
    async (roles) => {
      const actor = await createActor(roles);
      const { error } = await actor.client.rpc("check_rate_limit", params);
      expect(error?.code).toBe("42501");
    },
  );
});
