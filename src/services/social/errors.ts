import "server-only";

import { features } from "@/constants/features";
import { AppError } from "@/lib/security/errors";
import { fromDatabase } from "@/services/plantations/errors";

/** Fonctionnalité coupée : ses routes et ses actions répondent comme si elles n'existaient pas. */
export function assertSocialEnabled(): void {
  if (!features.social) throw new AppError("NOT_FOUND", { message: "réseau social désactivé" });
}

/** Les erreurs des fonctions du réseau social. `PL422` : le texte contient un mot refusé. */
export function fromSocialDatabase(error: { code?: string | null; message?: string }): AppError {
  if (error.code === "PL422") {
    return new AppError("VALIDATION_FAILED", { fields: ["body.content.banned"] });
  }
  return fromDatabase(error);
}
