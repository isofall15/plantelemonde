// Envoi d'une déclaration d'arbre. Le formulaire ne connaît que `PlantationSubmitter` : au
// Prompt 16, l'implémentation gardera l'arbre dans IndexedDB quand le réseau manque et répondra
// `queued`, sans que le formulaire change.

import type { z } from "zod";

import type { ErrorCode } from "@/lib/security/errors";
import type { createPlantationSchema } from "@/lib/validations/plantation";

export type PlantationSubmission = {
  clientId: string;
  /** La photo déjà compressée. */
  photo: Blob;
  data: Omit<z.input<typeof createPlantationSchema>, "client_id">;
};

export type SubmitFailure = {
  status: "failed";
  reason: "network" | "unavailable" | "unauthenticated" | "suspended" | "rateLimited" | "photo" | "invalid";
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

function formFor({ clientId, photo, data }: PlantationSubmission): FormData {
  const form = new FormData();
  form.set("data", JSON.stringify({ ...data, client_id: clientId }));
  form.set("photo", photo, photo.type === "image/jpeg" ? "arbre.jpg" : "arbre.webp");
  return form;
}

/** Envoi direct à l'API. */
export function createApiSubmitter(
  send: typeof fetch = (input, init) => fetch(input, init),
  timeoutMs: number = SEND_TIMEOUT_MS,
): PlantationSubmitter {
  return {
    async submit(draft) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await send("/api/plantations", {
          method: "POST",
          body: formFor(draft),
          signal: controller.signal,
        });
        const body = await bodyOf(response);
        if (!response.ok) return failureFor(response.status, body);
        // Une réponse 200 sans identifiant ne vient pas de l'API : portail Wi-Fi, proxy…
        return typeof body.data?.id === "string" ? { status: "sent", id: body.data.id } : failed("network");
      } catch {
        return failed("network");
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

/** L'implémentation en service. Le Prompt 16 change cette fonction, et rien d'autre. */
export function getPlantationSubmitter(): PlantationSubmitter {
  return createApiSubmitter();
}
