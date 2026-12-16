// @vitest-environment node
// Lecture des envois multipart, seule puis à travers withApi.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { createWithApi } from "@/lib/security/api-handler";
import { readMultipart } from "@/lib/security/multipart";

vi.mock("@/lib/auth/guards", () => ({
  requireUser: async () => ({ id: "awa", email: null, status: "active", roles: ["user"] }),
  requireRole: vi.fn(),
}));
vi.mock("@/lib/security/rate-limit", () => ({ enforceRateLimit: vi.fn() }));

const rule = { field: "photo", maxBytes: 1024, required: true } as const;
const optional = { ...rule, required: false } as const;
const MAX_DATA = 512;

const url = "http://localhost:3000/api/essai";
const sameOrigin = { origin: "http://localhost:3000", host: "localhost:3000" };

function form(parts: [string, string | Blob][]): FormData {
  const data = new FormData();
  for (const [name, value] of parts) data.append(name, value);
  return data;
}

const post = (body: BodyInit, headers: Record<string, string> = {}) =>
  new Request(url, { method: "POST", body, headers: { ...sameOrigin, ...headers } });

const photo = (size = 16) => new Blob([new Uint8Array(size).fill(7)], { type: "image/jpeg" });
const valid = () =>
  post(
    form([
      ["data", '{"city":"Diannah"}'],
      ["photo", photo()],
    ]),
  );

describe("readMultipart", () => {
  it("rend les champs et les octets du fichier", async () => {
    await expect(readMultipart(valid(), rule, MAX_DATA)).resolves.toEqual({
      data: '{"city":"Diannah"}',
      file: new Uint8Array(16).fill(7),
    });
  });

  it("rend null quand le fichier est facultatif et absent", async () => {
    await expect(readMultipart(post(form([["data", "{}"]])), optional, MAX_DATA)).resolves.toEqual({
      data: "{}",
      file: null,
    });
  });

  it.each(["application/json", "text/plain", "application/x-www-form-urlencoded"])("refuse %s", async (type) => {
    await expect(readMultipart(post("{}", { "content-type": type }), rule, MAX_DATA)).rejects.toMatchObject({
      code: "UNSUPPORTED_MEDIA_TYPE",
    });
  });

  it("refuse une requête sans Content-Type", async () => {
    const request = new Request(url, { method: "POST" });
    await expect(readMultipart(request, rule, MAX_DATA)).rejects.toMatchObject({ code: "UNSUPPORTED_MEDIA_TYPE" });
  });

  it.each([
    ["un corps qui n'est pas du multipart", "n'importe quoi"],
    ["un corps vide", ""],
  ])("refuse %s", async (_name, body) => {
    const request = post(body, { "content-type": "multipart/form-data; boundary=xyz" });
    await expect(readMultipart(request, rule, MAX_DATA)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("refuse une requête sans corps", async () => {
    const request = new Request(url, { method: "POST", headers: { "content-type": "multipart/form-data; boundary=x" } });
    await expect(readMultipart(request, rule, MAX_DATA)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it.each([
    ["sans la partie data", [["photo", photo()]]],
    ["data envoyée en fichier", [["data", photo()], ["photo", photo()]]],
    ["une partie en plus", [["data", "{}"], ["photo", photo()], ["autre", "x"]]],
    ["deux photos", [["data", "{}"], ["photo", photo()], ["photo", photo()]]],
    ["deux data", [["data", "{}"], ["data", "{}"], ["photo", photo()]]],
  ] as [string, [string, string | Blob][]][])("refuse %s", async (_name, parts) => {
    await expect(readMultipart(post(form(parts)), rule, MAX_DATA)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      fields: ["body"],
    });
  });

  it.each([
    ["absent", [["data", "{}"]]],
    ["envoyé comme du texte", [["data", "{}"], ["photo", "pas un fichier"]]],
  ] as [string, [string, string][]][])("nomme le champ du fichier quand il est %s", async (_name, parts) => {
    await expect(readMultipart(post(form(parts)), rule, MAX_DATA)).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
      fields: ["photo"],
    });
  });

  it("refuse un fichier facultatif envoyé comme du texte", async () => {
    const request = post(
      form([
        ["data", "{}"],
        ["photo", "pas un fichier"],
      ]),
    );
    await expect(readMultipart(request, optional, MAX_DATA)).rejects.toMatchObject({ fields: ["photo"] });
  });

  it("refuse un fichier plus lourd que la limite", async () => {
    const request = post(
      form([
        ["data", "{}"],
        ["photo", photo(1025)],
      ]),
    );
    await expect(readMultipart(request, rule, MAX_DATA)).rejects.toMatchObject({ code: "PAYLOAD_TOO_LARGE" });
  });

  it("refuse des champs plus lourds que la limite", async () => {
    const request = post(
      form([
        ["data", "é".repeat(300)],
        ["photo", photo()],
      ]),
    );
    await expect(readMultipart(request, rule, MAX_DATA)).rejects.toMatchObject({ code: "PAYLOAD_TOO_LARGE" });
  });

  it("refuse sur la foi d'un Content-Length trop grand, sans lire le corps", async () => {
    const read = vi.fn();
    const request = {
      headers: new Headers({ "content-type": "multipart/form-data; boundary=x", "content-length": "99999999" }),
      get body() {
        read();
        return null;
      },
    } as unknown as Request;

    await expect(readMultipart(request, rule, MAX_DATA)).rejects.toMatchObject({ code: "PAYLOAD_TOO_LARGE" });
    expect(read).not.toHaveBeenCalled();
  });

  it("arrête de lire un corps sans longueur annoncée dès qu'il dépasse la limite", async () => {
    let served = 0;
    const cancelled = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        served += 1;
        controller.enqueue(new Uint8Array(8 * 1024));
      },
      cancel: cancelled,
    });
    const request = new Request(url, {
      method: "POST",
      body,
      headers: { "content-type": "multipart/form-data; boundary=x" },
      duplex: "half",
    } as RequestInit);

    await expect(readMultipart(request, rule, MAX_DATA)).rejects.toMatchObject({ code: "PAYLOAD_TOO_LARGE" });
    expect(cancelled).toHaveBeenCalled();
    expect(served).toBeLessThan(10);
  });
});

describe("withApi avec un envoi de fichier", () => {
  const api = createWithApi({
    "POST /api/essai": { auth: "user", rateLimit: { max: 5, windowSeconds: 60 } },
  });
  const handler = vi.fn(async () => ({ data: "ok", status: 201 }));
  const schema = { body: z.strictObject({ city: z.string().min(2) }) };
  const route = api({ route: "POST /api/essai", schema, upload: rule }, handler);
  const bare = api({ route: "POST /api/essai", upload: optional }, handler);
  const context = { params: Promise.resolve({}) };

  beforeEach(() => {
    handler.mockClear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("donne au handler les champs validés et les octets du fichier", async () => {
    const response = await route(valid(), context);

    expect(response.status).toBe(201);
    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({ body: { city: "Diannah" }, file: new Uint8Array(16).fill(7) }),
    );
  });

  it.each([
    ["champs invalides", '{"city":"D"}', "body.city"],
    ["champs qui ne sont pas du JSON", "{pas du json", "body"],
  ])("répond 400 sans appeler le handler : %s", async (_name, data, field) => {
    const response = await route(
      post(
        form([
          ["data", data],
          ["photo", photo()],
        ]),
      ),
      context,
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "VALIDATION_FAILED", fields: [field] } });
    expect(handler).not.toHaveBeenCalled();
  });

  it("répond 415 à du JSON nu", async () => {
    const response = await route(post('{"city":"Diannah"}', { "content-type": "application/json" }), context);
    expect(response.status).toBe(415);
    expect(handler).not.toHaveBeenCalled();
  });

  it("sans schéma, ne donne que le fichier", async () => {
    await bare(post(form([["data", '{"city":"Diannah"}']])), context);
    expect(handler).toHaveBeenCalledWith(expect.objectContaining({ body: undefined, file: null }));
  });
});
