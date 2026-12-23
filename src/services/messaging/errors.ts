import "server-only";

import { features } from "@/constants/features";
import { AppError } from "@/lib/security/errors";
import { fromDatabase } from "@/services/plantations/errors";

/** Fonctionnalité coupée : ses routes répondent comme si elles n'existaient pas. */
export function assertMessagingEnabled(): void {
  if (!features.messaging) throw new AppError("NOT_FOUND", { message: "messagerie désactivée" });
}

// Les codes levés par les fonctions de la migration « messagerie ». Le champ dit au navigateur quelle
// phrase afficher.
const refusals: Record<string, () => AppError> = {
  // La clé d'une des deux personnes a changé : l'appareil relit les clés et chiffre de nouveau.
  PL412: () => new AppError("CONFLICT", { fields: ["messaging.keys"] }),
  PL423: () => new AppError("FORBIDDEN", { fields: ["messaging.muted"] }),
  PL428: () => new AppError("RATE_LIMITED", { retryAfterSeconds: 60 }),
  PL429: () => new AppError("RATE_LIMITED", { retryAfterSeconds: 3600, fields: ["messaging.daily"] }),
  PL451: () => new AppError("FORBIDDEN", { fields: ["messaging.blocked"] }),
};

export function fromMessagingDatabase(error: { code?: string | null; message?: string }): AppError {
  return refusals[error.code ?? ""]?.() ?? fromDatabase(error);
}
