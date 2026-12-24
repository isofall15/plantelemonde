import "server-only";

// Qui peut lancer une tâche planifiée : seulement l'appel qui porte le secret, comme le fait
// Vercel Cron avec `Authorization: Bearer <CRON_SECRET>`.

import { createHash, timingSafeEqual } from "node:crypto";

import { getServerEnv } from "@/lib/env.server";

/** En dessous, un secret se devine. */
const MIN_LENGTH = 16;

const digest = (value: string) => createHash("sha256").update(value).digest();

export function isScheduledCall(headers: Headers): boolean {
  const secret = getServerEnv().CRON_SECRET;
  // Sans secret configuré, rien ne passe.
  if (!secret || secret.length < MIN_LENGTH) return false;
  return timingSafeEqual(digest(headers.get("authorization") ?? ""), digest(`Bearer ${secret}`));
}
