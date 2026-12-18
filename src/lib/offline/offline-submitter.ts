// L'envoi qui ne perd rien : direct quand le réseau répond, gardé sur le téléphone sinon. Il
// respecte `PlantationSubmitter` : le formulaire ne sait pas lequel des deux s'est produit.

import { SYNC_TAG } from "@/constants/offline";

import { readIdentity, type Identity } from "./identity";
import { createOutbox, type Outbox } from "./outbox";
import { requestPersistence } from "./storage-quota";
import type { PlantationSubmission, PlantationSubmitter, SubmitResult } from "./submitter";

export type OfflineSubmitterDependencies = {
  /** L'envoi direct au nom de ce compte, ou sans le préciser. */
  direct: (ownerId: string | null) => PlantationSubmitter;
  identity?: () => Promise<Identity | null>;
  outbox?: Pick<Outbox, "add">;
  online?: () => boolean;
  /** Appelé après qu'un arbre a été gardé. */
  onQueued?: () => void;
};

/** Demande au navigateur d'envoyer la file même si l'application est fermée d'ici là. */
export async function scheduleBackgroundSync(): Promise<void> {
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    const sync = (registration as { sync?: { register(tag: string): Promise<void> } } | undefined)?.sync;
    await sync?.register(SYNC_TAG);
  } catch {
    // Navigateur sans Background Sync, ou refus : l'application enverra à sa prochaine ouverture.
  }
}

function afterKeeping(): void {
  void requestPersistence();
  void scheduleBackgroundSync();
}

export class OfflinePlantationSubmitter implements PlantationSubmitter {
  private readonly deps: Required<OfflineSubmitterDependencies>;

  constructor(deps: OfflineSubmitterDependencies) {
    this.deps = {
      identity: () => readIdentity(),
      outbox: createOutbox(),
      online: () => navigator.onLine !== false,
      onQueued: afterKeeping,
      ...deps,
    };
  }

  async submit(draft: PlantationSubmission): Promise<SubmitResult> {
    // Sans base locale ou sans personne connue, il n'y a nulle part où garder l'arbre.
    const identity = await this.deps.identity().catch(() => null);
    if (!identity) return this.deps.direct(null).submit(draft);

    if (!this.deps.online()) {
      return (await this.keep(identity.userId, draft)) ?? { status: "failed", reason: "network", fields: [] };
    }

    const result = await this.deps.direct(identity.userId).submit(draft);
    // Réseau coupé ou site en panne. Si l'arbre était en fait arrivé, le même `client_id` le
    // retrouvera au prochain essai, sans doublon.
    if (result.status === "failed" && (result.reason === "network" || result.reason === "unavailable")) {
      return (await this.keep(identity.userId, draft)) ?? result;
    }
    return result;
  }

  /** `null` : la base locale a refusé, l'arbre n'est pas gardé. */
  private async keep(userId: string, draft: PlantationSubmission): Promise<SubmitResult | null> {
    const full: SubmitResult = { status: "failed", reason: "storage", fields: [] };
    try {
      if ((await this.deps.outbox.add(userId, draft)) === "full") return full;
    } catch (error) {
      return error instanceof DOMException && error.name === "QuotaExceededError" ? full : null;
    }
    this.deps.onQueued();
    return { status: "queued" };
  }
}
