import { afterEach, describe, expect, it, vi } from "vitest";

import { newClientId } from "@/lib/offline/client-id";

const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("newClientId", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("tire un UUID v4, différent à chaque fois", () => {
    const ids = new Set(Array.from({ length: 200 }, newClientId));

    expect(ids.size).toBe(200);
    for (const id of ids) expect(id).toMatch(uuidV4);
  });

  it("reste un UUID v4 quand le navigateur n'a pas randomUUID", () => {
    const real = globalThis.crypto;
    vi.stubGlobal("crypto", { getRandomValues: real.getRandomValues.bind(real) });

    for (let attempt = 0; attempt < 200; attempt++) expect(newClientId()).toMatch(uuidV4);
  });

  it.each([
    [0x00, "00000000-0000-4000-8000-000000000000"],
    [0xff, "ffffffff-ffff-4fff-bfff-ffffffffffff"],
  ])("pose la version et la variante sur des octets à %d", (value, expected) => {
    vi.stubGlobal("crypto", { getRandomValues: (bytes: Uint8Array) => bytes.fill(value) });

    expect(newClientId()).toBe(expected);
  });
});
