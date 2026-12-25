// Les icônes des boutons d'action, désignées par leur nom : un composant serveur ne peut pas passer
// un composant à un composant client.

import { BadgeCheck, BadgeX, Ban, Eye, EyeOff, Trash2, Undo2, type LucideIcon } from "lucide-react";

export const actionButtonIcons = {
  verify: BadgeCheck,
  unverify: BadgeX,
  suspend: Ban,
  show: Eye,
  hide: EyeOff,
  delete: Trash2,
  restore: Undo2,
} as const satisfies Record<string, LucideIcon>;

export type ActionIcon = keyof typeof actionButtonIcons;
