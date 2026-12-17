import "server-only";

// Recherche d'un lieu, relayée au service de géocodage (docs/DECISIONS.md, D-058). Le visiteur ne
// lui parle jamais : le service ne voit ni son adresse IP ni ses autres recherches, et notre serveur
// est le seul à devoir respecter sa limite d'une requête par seconde.

import { z } from "zod";

import { geocoder } from "@/constants/map";
import { SITE_NAME } from "@/constants/site";
import type { Locale } from "@/i18n/locales";
import { getPublicEnv } from "@/lib/env";
import type { Place } from "@/lib/map/types";
import { AppError } from "@/lib/security/errors";
import { consumeRateLimit } from "@/services/security/rate-limit-store";

export const placesCache = { seconds: 86_400, staleSeconds: 86_400 };

/** Une requête par seconde pour tout le site, quel que soit le nombre de visiteurs. */
const serviceLimit = { max: 1, windowSeconds: 1 };

const degrees = z
  .string()
  .transform(Number)
  .pipe(z.number().min(-180).max(180));
const answerSchema = z.array(
  z.object({
    display_name: z.string(),
    // Ordre de Nominatim : sud, nord, ouest, est.
    boundingbox: z.tuple([degrees, degrees, degrees, degrees]),
  }),
);

function unavailable(message: string, cause?: unknown): AppError {
  return new AppError("SERVICE_UNAVAILABLE", { message, cause });
}

export async function searchPlaces(query: string, locale: Locale): Promise<Place[]> {
  const verdict = await consumeRateLimit("map.places|service", serviceLimit);
  if (!verdict.allowed) {
    throw new AppError("RATE_LIMITED", { retryAfterSeconds: Math.max(1, verdict.retryAfterSeconds) });
  }

  const url = new URL(geocoder.url);
  url.search = new URLSearchParams({
    q: query,
    format: "jsonv2",
    limit: String(geocoder.maxResults),
    "accept-language": locale,
  }).toString();

  let body: unknown;
  try {
    const response = await fetch(url, {
      // Le service demande à chaque application de se nommer.
      headers: { "User-Agent": `${SITE_NAME}/1.0 (+${getPublicEnv().NEXT_PUBLIC_SITE_URL})` },
      signal: AbortSignal.timeout(geocoder.timeoutMs),
      cache: "no-store",
    });
    if (!response.ok) throw unavailable(`géocodage : réponse ${response.status}`);
    body = await response.json();
  } catch (error) {
    throw error instanceof AppError ? error : unavailable("géocodage injoignable", error);
  }

  const answer = answerSchema.safeParse(body);
  if (!answer.success) throw unavailable("géocodage : réponse illisible", answer.error);

  return answer.data.slice(0, geocoder.maxResults).map(({ display_name: name, boundingbox }) => {
    const [south, north, west, east] = boundingbox;
    return { name, box: [west, south, east, north] };
  });
}
