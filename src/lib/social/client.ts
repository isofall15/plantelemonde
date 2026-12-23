// Les appels du navigateur aux routes du réseau social. Une panne de réseau est un échec comme un
// autre : rien n'est lancé, et l'écran sait quoi dire.

import type { ErrorCode } from "@/lib/security/errors";

export type SocialErrorCode = ErrorCode | "network" | "banned";

export type SocialFailure = { ok: false; code: SocialErrorCode; retryAfterSeconds?: number | undefined };

export type SocialResult<T> = { ok: true; data: T } | SocialFailure;

type Body = {
  data?: unknown;
  error?: { code?: ErrorCode; fields?: string[]; retryAfterSeconds?: number };
};

export async function socialRequest<T>(
  path: string,
  options: { method?: "GET" | "POST" | "DELETE"; body?: object; signal?: AbortSignal } = {},
): Promise<SocialResult<T>> {
  const { method = "GET", body, signal } = options;
  try {
    const response = await fetch(path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      ...(signal ? { signal } : {}),
      ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
    });
    const answer = (await response.json()) as Body;
    if (response.ok && "data" in answer) return { ok: true, data: answer.data as T };

    const error = answer.error;
    const banned = error?.fields?.includes("body.content.banned");
    return {
      ok: false,
      code: banned ? "banned" : (error?.code ?? "INTERNAL"),
      retryAfterSeconds: error?.retryAfterSeconds,
    };
  } catch {
    // Coupure, délai dépassé, ou portail Wi-Fi qui répond autre chose que du JSON.
    return { ok: false, code: "network" };
  }
}
