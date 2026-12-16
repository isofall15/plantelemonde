import type { Database as Generated } from "./database";

// `database.ts` est généré (`npm run db:types`) et ne se modifie pas à la main. Les précisions
// que le générateur ne peut pas deviner sont ici : c'est ce type-ci que le code importe.

type Plantations = Generated["public"]["Tables"]["plantations"];

/** Colonnes NOT NULL remplies par déclencheur : on ne les fournit pas à l'insertion. */
type FilledByTrigger = "continent_code" | "public_location";

type PlantationInsert = Omit<Plantations["Insert"], FilledByTrigger> &
  Partial<Pick<Plantations["Insert"], FilledByTrigger>>;

export type Database = Omit<Generated, "public"> & {
  public: Omit<Generated["public"], "Tables"> & {
    Tables: Omit<Generated["public"]["Tables"], "plantations"> & {
      plantations: Omit<Plantations, "Insert"> & { Insert: PlantationInsert };
    };
  };
};
