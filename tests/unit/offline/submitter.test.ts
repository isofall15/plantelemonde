// Envoi d'une déclaration : ce que le formulaire apprend de chaque issue possible.
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  createApiReviser,
  createApiSubmitter,
  getPlantationSubmitter,
  SEND_TIMEOUT_MS,
  type PlantationSubmission,
} from "@/lib/offline/submitter";

const submission: PlantationSubmission = {
  clientId: "6f9a1c1e-3b7a-4d2b-9b1a-0d8f3c2e1a4b",
  photo: new Blob(["pixels"], { type: "image/webp" }),
  data: {
    tree_type_id: 4,
    country_code: "SN",
    city: "Kafountine",
    latitude: 12.9234,
    longitude: -16.7432,
    location_source: "gps",
    accuracy_m: 8,
    planted_on: "2026-12-15",
    message: null,
  },
};

const id = "0b8e4a52-9d0c-4b6e-8c0e-2f5d7a1b9c33";
const json = (status: number, body: unknown) => async () => Response.json(body, { status });
const refusal = (status: number, code: string, fields?: string[]) => json(status, { error: { code, fields } });

describe("envoi à l'API", () => {
  it("envoie la déclaration, son identifiant d'envoi et la photo en un appel", async () => {
    const send = vi.fn<typeof fetch>(json(201, { data: { id } }));

    await createApiSubmitter(send).submit(submission);

    expect(send).toHaveBeenCalledOnce();
    const [url, init] = send.mock.calls[0]!;
    expect(url).toBe("/api/plantations");
    expect(init?.method).toBe("POST");
    const form = init?.body as FormData;
    expect(JSON.parse(form.get("data") as string)).toEqual({ ...submission.data, client_id: submission.clientId });
    expect((form.get("photo") as File).name).toBe("arbre.webp");
  });

  it("une photo en JPEG part sous un nom en .jpg", async () => {
    const send = vi.fn<typeof fetch>(json(201, { data: { id } }));

    await createApiSubmitter(send).submit({ ...submission, photo: new Blob(["pixels"], { type: "image/jpeg" }) });

    expect(((send.mock.calls[0]![1]?.body as FormData).get("photo") as File).name).toBe("arbre.jpg");
  });

  it.each([
    ["déclaration créée", 201],
    ["envoi déjà reçu une première fois", 200],
  ])("%s : envoyée, avec son identifiant", async (_name, status) => {
    expect(await createApiSubmitter(json(status, { data: { id } })).submit(submission)).toEqual({ status: "sent", id });
  });
});

describe("panne de réseau", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("une requête qui ne part pas : « network », sans lever, et la saisie est intacte", async () => {
    const before = structuredClone(submission.data);
    const send = async () => {
      throw new TypeError("Failed to fetch");
    };

    expect(await createApiSubmitter(send).submit(submission)).toEqual({ status: "failed", reason: "network", fields: [] });
    expect(submission.data).toEqual(before);
    expect(submission.clientId).toBe("6f9a1c1e-3b7a-4d2b-9b1a-0d8f3c2e1a4b");
  });

  it("le second essai repart avec le même identifiant d'envoi", async () => {
    const send = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockImplementationOnce(json(200, { data: { id } }));
    const submitter = createApiSubmitter(send);

    await submitter.submit(submission);
    expect(await submitter.submit(submission)).toEqual({ status: "sent", id });

    const ids = send.mock.calls.map(([, init]) => (JSON.parse((init?.body as FormData).get("data") as string) as { client_id: string }).client_id);
    expect(ids).toEqual([submission.clientId, submission.clientId]);
  });

  it("un serveur muet est abandonné après le délai", async () => {
    vi.useFakeTimers();
    const send: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("abandon", "AbortError")));
      });

    const result = createApiSubmitter(send).submit(submission);
    await vi.advanceTimersByTimeAsync(SEND_TIMEOUT_MS);

    expect(await result).toEqual({ status: "failed", reason: "network", fields: [] });
  });

  it.each([
    ["une page de portail Wi-Fi", async () => new Response("<html>Connectez-vous au Wi-Fi</html>")],
    ["un JSON sans identifiant", json(200, { data: {} })],
    ["un JSON qui n'est pas un objet", json(200, null)],
  ])("un « succès » qui ne vient pas de l'API (%s) : « network »", async (_name, send) => {
    expect(await createApiSubmitter(send).submit(submission)).toMatchObject({ status: "failed", reason: "network" });
  });
});

describe("refus du serveur", () => {
  it.each([
    [401, "UNAUTHENTICATED", "unauthenticated"],
    [403, "ACCOUNT_SUSPENDED", "suspended"],
    [429, "RATE_LIMITED", "rateLimited"],
    [413, "PAYLOAD_TOO_LARGE", "photo"],
    [415, "UNSUPPORTED_MEDIA_TYPE", "photo"],
    [500, "INTERNAL", "unavailable"],
    [503, "SERVICE_UNAVAILABLE", "unavailable"],
    [409, "CONFLICT", "unavailable"],
  ])("%d %s : « %s »", async (status, code, reason) => {
    expect(await createApiSubmitter(refusal(status, code)).submit(submission)).toEqual({
      status: "failed",
      reason,
      fields: [],
    });
  });

  it("une photo refusée à la validation : « photo »", async () => {
    expect(await createApiSubmitter(refusal(400, "VALIDATION_FAILED", ["photo"])).submit(submission)).toEqual({
      status: "failed",
      reason: "photo",
      fields: [],
    });
  });

  it("un champ refusé : « invalid », avec les champs", async () => {
    expect(await createApiSubmitter(refusal(400, "VALIDATION_FAILED", ["body.city"])).submit(submission)).toEqual({
      status: "failed",
      reason: "invalid",
      fields: ["body.city"],
    });
  });

  it("un refus de validation sans champ : « invalid »", async () => {
    expect(await createApiSubmitter(refusal(400, "VALIDATION_FAILED")).submit(submission)).toEqual({
      status: "failed",
      reason: "invalid",
      fields: [],
    });
  });

  it.each([
    [413, "photo"],
    [429, "rateLimited"],
    [502, "unavailable"],
  ])("réponse %d d'un intermédiaire, sans code : « %s »", async (status, reason) => {
    const send = async () => new Response("<html>", { status });

    expect(await createApiSubmitter(send).submit(submission)).toEqual({ status: "failed", reason, fields: [] });
  });
});

describe("getPlantationSubmitter", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("envoie directement à l'API, avec le fetch du navigateur", async () => {
    const send = vi.fn(json(201, { data: { id } }));
    vi.stubGlobal("fetch", send);

    expect(await getPlantationSubmitter().submit(submission)).toEqual({ status: "sent", id });
    expect(send).toHaveBeenCalledOnce();
  });
});

describe("correction d'un arbre déjà déclaré", () => {
  const revision = { photo: null, data: submission.data };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("part en PATCH sur l'arbre, sans identifiant d'envoi et sans photo quand elle est gardée", async () => {
    const send = vi.fn<typeof fetch>(json(200, { data: { id } }));

    expect(await createApiReviser(send).revise(id, revision)).toEqual({ status: "sent", id });

    const [url, init] = send.mock.calls[0]!;
    expect(url).toBe(`/api/plantations/${id}`);
    expect(init?.method).toBe("PATCH");
    const form = init?.body as FormData;
    expect(JSON.parse(form.get("data") as string)).toEqual(submission.data);
    expect(form.has("photo")).toBe(false);
  });

  it("une nouvelle photo part avec la correction", async () => {
    const send = vi.fn<typeof fetch>(json(200, { data: { id } }));

    await createApiReviser(send).revise(id, { ...revision, photo: submission.photo });

    expect(((send.mock.calls[0]![1]?.body as FormData).get("photo") as File).name).toBe("arbre.webp");
  });

  it("l'identifiant ne peut pas sortir de son segment d'URL", async () => {
    const send = vi.fn<typeof fetch>(json(200, { data: { id } }));

    await createApiReviser(send).revise("../profile", revision);

    expect(send.mock.calls[0]![0]).toBe("/api/plantations/..%2Fprofile");
  });

  it.each([
    [404, "NOT_FOUND"],
    [409, "CONFLICT"],
  ])("réponse %i : l'arbre n'est plus corrigeable, « locked »", async (status, code) => {
    expect(await createApiReviser(refusal(status, code)).revise(id, revision)).toEqual({
      status: "failed",
      reason: "locked",
      fields: [],
    });
  });

  it.each([
    [401, "UNAUTHENTICATED", "unauthenticated"],
    [429, "RATE_LIMITED", "rateLimited"],
    [500, "INTERNAL", "unavailable"],
  ])("réponse %i : le même refus que pour une déclaration, « %s »", async (status, code, reason) => {
    expect(await createApiReviser(refusal(status, code)).revise(id, revision)).toMatchObject({ status: "failed", reason });
  });

  it("sans réseau : « network », sans lever", async () => {
    const send = async () => {
      throw new TypeError("Failed to fetch");
    };

    expect(await createApiReviser(send).revise(id, revision)).toEqual({ status: "failed", reason: "network", fields: [] });
  });

  it("par défaut, elle passe par le fetch du navigateur", async () => {
    const send = vi.fn<typeof fetch>(json(200, { data: { id } }));
    vi.stubGlobal("fetch", send);

    expect(await createApiReviser().revise(id, revision)).toEqual({ status: "sent", id });
    expect(send).toHaveBeenCalledOnce();
  });
});
