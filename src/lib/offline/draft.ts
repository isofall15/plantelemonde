// Brouillon de l'assistant « Planter un arbre », gardé dans le stockage de session : il survit à
// un rechargement accidentel et disparaît avec l'onglet, ou à la déconnexion (auth/local-data.ts).
//
// Un stockage refusé, plein ou abîmé n'est jamais une erreur : l'assistant continue, sans brouillon.

import { z } from "zod";

import type { PreparedPhoto } from "./prepare-photo";

const fieldsSchema = z.object({
  /** Coordonnées telles qu'elles sont écrites dans les champs. */
  latitude: z.string(),
  longitude: z.string(),
  locationSource: z.enum(["gps", "manual"]),
  accuracy: z.number().nullable(),
  treeTypeId: z.number().nullable(),
  treeName: z.string(),
  /** « Autre » est choisi : le nom de l'arbre s'écrit dans `otherTreeLabel`. */
  treeIsOther: z.boolean(),
  otherTreeLabel: z.string(),
  countryCode: z.string(),
  // Noms affichés, gardés pour que le récapitulatif se lise même sans réseau.
  countryName: z.string(),
  continentName: z.string(),
  city: z.string(),
  plantedOn: z.string(),
  message: z.string(),
});

export type PlantationFields = z.infer<typeof fieldsSchema>;

/** Une photo déjà enregistrée sur le serveur, montrée quand on corrige un arbre. */
export type StoredPhoto = { url: string; width: number; height: number };

const draftSchema = z.object({
  clientId: z.uuidv4(),
  step: z.int().min(0),
  fields: fieldsSchema,
});

export type PlantationFormDraft = z.infer<typeof draftSchema>;

const photoSchema = z.object({
  data: z.string(),
  type: z.string(),
  width: z.number(),
  height: z.number(),
  originalBytes: z.number(),
  location: z.object({ latitude: z.number(), longitude: z.number() }).nullable(),
});

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  // Par tranches : passer des centaines de milliers d'arguments à une fonction déborde la pile.
  for (let start = 0; start < bytes.length; start += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  }
  return btoa(binary);
}

function fromBase64(data: string, type: string): Blob | null {
  try {
    return new Blob([Uint8Array.from(atob(data), (character) => character.charCodeAt(0))], { type });
  } catch {
    return null;
  }
}

type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export type DraftStore = {
  load(): { draft: PlantationFormDraft; photo: PreparedPhoto | null } | null;
  save(draft: PlantationFormDraft): void;
  savePhoto(photo: PreparedPhoto): Promise<void>;
  clear(): void;
};

/** Le brouillon de cette personne : sur un appareil partagé, chacune a le sien. */
export function createDraftStore(
  userId: string,
  getStorage: () => DraftStorage = () => window.sessionStorage,
): DraftStore {
  const key = `ptm:plant:v1:${userId}`;
  const photoKey = `${key}:photo`;
  // Change à chaque photo et à chaque effacement : une écriture en retard ne ressuscite rien.
  let generation = 0;

  const read = (name: string): unknown => {
    try {
      return JSON.parse(getStorage().getItem(name) ?? "null");
    } catch {
      return null;
    }
  };
  const write = (name: string, value: unknown): void => {
    try {
      getStorage().setItem(name, JSON.stringify(value));
    } catch {
      // Stockage plein ou refusé.
    }
  };
  const remove = (name: string): void => {
    try {
      getStorage().removeItem(name);
    } catch {
      // Stockage refusé.
    }
  };

  return {
    load() {
      const draft = draftSchema.safeParse(read(key));
      if (!draft.success) return null;

      const stored = photoSchema.safeParse(read(photoKey));
      const blob = stored.success ? fromBase64(stored.data.data, stored.data.type) : null;
      if (!stored.success || !blob) return { draft: draft.data, photo: null };

      const { width, height, originalBytes, location } = stored.data;
      return { draft: draft.data, photo: { blob, width, height, originalBytes, location } };
    },

    save(draft) {
      write(key, draft);
    },

    async savePhoto({ blob, width, height, originalBytes, location }) {
      const mine = ++generation;
      // L'ancienne photo part tout de suite : si la nouvelle ne tient pas, elle ne doit pas revenir.
      remove(photoKey);
      const data = await toBase64(blob);
      if (mine !== generation) return;
      write(photoKey, { data, type: blob.type, width, height, originalBytes, location });
    },

    clear() {
      generation++;
      remove(key);
      remove(photoKey);
    },
  };
}
