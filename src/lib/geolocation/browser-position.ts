// Position du téléphone, avec une réponse dans tous les cas.

export type PositionResult =
  | { ok: true; latitude: number; longitude: number; accuracy: number }
  | { ok: false; reason: "denied" | "timeout" | "unavailable" };

/** Temps laissé au GPS une fois l'autorisation donnée. */
const FIX_TIMEOUT_MS = 20_000;
/**
 * Marge au-delà de laquelle on n'attend plus : le délai du navigateur ne court pas tant que la
 * demande d'autorisation est à l'écran, et certains ne répondent jamais si on la balaie.
 */
const PROMPT_GRACE_MS = 15_000;

// Codes de GeolocationPositionError.
const PERMISSION_DENIED = 1;
const TIMEOUT = 3;

// Six décimales : une dizaine de centimètres, bien en dessous de ce qu'un téléphone mesure.
const round = (value: number) => Math.round(value * 1e6) / 1e6;

export function currentPosition(
  geolocation: Pick<Geolocation, "getCurrentPosition"> | undefined = navigator.geolocation,
): Promise<PositionResult> {
  if (!geolocation) return Promise.resolve({ ok: false, reason: "unavailable" });

  return new Promise((resolve) => {
    const settle = (result: PositionResult) => {
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => settle({ ok: false, reason: "timeout" }), FIX_TIMEOUT_MS + PROMPT_GRACE_MS);

    geolocation.getCurrentPosition(
      ({ coords }) =>
        settle({
          ok: true,
          latitude: round(coords.latitude),
          longitude: round(coords.longitude),
          // Les bornes de la colonne `accuracy_m`.
          accuracy: Math.min(100_000, Math.max(0, Math.round(coords.accuracy))),
        }),
      ({ code }) =>
        settle({ ok: false, reason: code === PERMISSION_DENIED ? "denied" : code === TIMEOUT ? "timeout" : "unavailable" }),
      { enableHighAccuracy: true, maximumAge: 0, timeout: FIX_TIMEOUT_MS },
    );
  });
}
