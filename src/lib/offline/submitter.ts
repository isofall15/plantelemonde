// Envoi d'une déclaration d'arbre. Le formulaire ne connaît que `PlantationSubmitter` : quand le
// réseau manque, l'arbre est gardé sur le téléphone et la réponse est `queued`.

import type { z } from "zod";

import { DIRECT_SEND_TIMEOUT_MS } from "@/constants/offline";
import type { ErrorCode } from "@/lib/security/errors";
import type { createPlantationSchema } from "@/lib/validations/plantation";

import { OfflinePlantationSubmitter } from "./offline-submitter";
import { ownerFetch } from "./owner-fetch";

export type PlantationSubmission = {
  clientId: string;
  /** La photo déjà compressée. */
  photo: Blob;
  data: Omit<z.input<typeof createPlantationSchema>, "client_id">;
};

export type SubmitFailure = {
  status: "failed";
  /** `locked` : l'arbre à corriger a changé d'état entre-temps, ou n'existe plus. */
  reason:
    | "network"
    | "unavailable"
    | "unauthenticated"
    | "suspended"
    | "rateLimited"
    | "photo"
    | "invalid"
    | "locked"
    /** Plus de place pour garder l'arbre sur le téléphone. */
    | "storage";
  /** Champs refusés par le serveur, quand `reason` vaut `invalid`. */
  fields: readonly string[];
};

export type SubmitResult =
  | { status: "sent"; id: string }
  /** Gardée sur l'appareil : elle partira quand le réseau reviendra. */
  | { status: "queued" }
  | SubmitFailure;

export interface PlantationSubmitter {
  /** Ne lève jamais : tout échec est une valeur, que le formulaire sait dire. */
  submit(draft: PlantationSubmission): Promise<SubmitResult>;
}

/** Au-delà, on rend la main. Le même `client_id` repartira au prochain essai. */
export const SEND_TIMEOUT_MS = 180_000;

const failed = (reason: SubmitFailure["reason"], fields: readonly string[] = []): SubmitFailure => ({
  status: "failed",
  reason,
  fields,
});

type Body = {
  data?: { id?: unknown };
  error?: { code?: ErrorCode; fields?: readonly string[] };
};

function failureFor(status: number, body: Body): SubmitFailure {
  switch (body.error?.code) {
    // La session est celle d'une autre personne : il faut se reconnecter avec le bon compte.
    case "ACCOUNT_MISMATCH":
    case "UNAUTHENTICATED":
      return failed("unauthenticated");
    case "ACCOUNT_SUSPENDED":
      return failed("suspended");
    case "RATE_LIMITED":
      return failed("rateLimited");
    case "PAYLOAD_TOO_LARGE":
    case "UNSUPPORTED_MEDIA_TYPE":
      return failed("photo");
    case "VALIDATION_FAILED": {
      const fields = body.error.fields ?? [];
      return fields.includes("photo") ? failed("photo") : failed("invalid", fields);
    }
    default:
      // Un pare-feu ou un hébergeur peut répondre avant l'application, sans code.
      if (status === 413) return failed("photo");
      if (status === 429) return failed("rateLimited");
      return failed("unavailable");
  }
}

async function bodyOf(response: Response): Promise<Body> {
  try {
    const value: unknown = await response.json();
    return typeof value === "object" && value !== null ? value : {};
  } catch {
    return {};
  }
}

function formFor(data: object, photo: Blob | null): FormData {
  const form = new FormData();
  form.set("data", JSON.stringify(data));
  if (photo) form.set("photo", photo, photo.type === "image/jpeg" ? "arbre.jpg" : "arbre.webp");
  return form;
}

type Send = typeof fetch;
const browserFetch: Send = (input, init) => fetch(input, init);

async function sendForm(
  send: Send,
  timeoutMs: number,
  request: { url: string; method: "POST" | "PATCH"; form: FormData },
): Promise<SubmitResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await send(request.url, { method: request.method, body: request.form, signal: controller.signal });
    const body = await bodyOf(response);
    if (!response.ok) return failureFor(response.status, body);
    // Une réponse 200 sans identifiant ne vient pas de l'API : portail Wi-Fi, proxy…
    return typeof body.data?.id === "string" ? { status: "sent", id: body.data.id } : failed("network");
  } catch {
    return failed("network");
  } finally {
    clearTimeout(timer);
  }
}

/** Envoi direct à l'API. */
export function createApiSubmitter(
  send: Send = browserFetch,
  timeoutMs: number = SEND_TIMEOUT_MS,
): PlantationSubmitter {
  return {
    submit: ({ clientId, photo, data }) =>
      sendForm(send, timeoutMs, {
        url: "/api/plantations",
        method: "POST",
        form: formFor({ ...data, client_id: clientId }, photo),
      }),
  };
}

export type PlantationRevision = {
  /** La nouvelle photo, déjà compressée ; `null` : la photo déclarée est gardée. */
  photo: Blob | null;
  data: PlantationSubmission["data"];
};

export interface PlantationReviser {
  /** Corrige un arbre et le renvoie en modération. Ne lève jamais, comme `submit`. */
  revise(id: string, revision: PlantationRevision): Promise<SubmitResult>;
}

/** Correction envoyée directement à l'API : elle ne se met pas en file hors connexion. */
export function createApiReviser(
  send: Send = browserFetch,
  timeoutMs: number = SEND_TIMEOUT_MS,
): PlantationReviser {
  return {
    async revise(id, { photo, data }) {
      let status = 0;
      const result = await sendForm(
        async (input, init) => {
          const response = await send(input, init);
          status = response.status;
          return response;
        },
        timeoutMs,
        { url: `/api/plantations/${encodeURIComponent(id)}`, method: "PATCH", form: formFor(data, photo) },
      );
      return result.status === "failed" && (status === 404 || status === 409) ? failed("locked") : result;
    },
  };
}

/** L'implémentation en service : elle garde sur le téléphone ce qui ne peut pas partir. */
export function getPlantationSubmitter(): PlantationSubmitter {
  return new OfflinePlantationSubmitter({
    direct: (ownerId) =>
      createApiSubmitter(ownerId ? ownerFetch(ownerId) : browserFetch, DIRECT_SEND_TIMEOUT_MS),
  });
}
