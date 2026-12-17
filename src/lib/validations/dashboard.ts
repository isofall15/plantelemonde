// Paramètres des pages de l'espace personnel. Ils viennent de l'URL : une valeur illisible est
// ignorée plutôt que refusée, la page s'affiche comme sans elle.

import { z } from "zod";

import { plantationStatuses } from "./plantation";

/** `statut` : le filtre choisi. `suite` : le curseur de la page suivante. */
export const plantationListSearchSchema = z.object({
  statut: z.enum(plantationStatuses).optional().catch(undefined),
  suite: z.string().max(300).optional().catch(undefined),
});

export type PlantationListSearch = z.output<typeof plantationListSearchSchema>;

export const markNotificationReadSchema = z.object({ id: z.uuid() });

export const markAllNotificationsReadSchema = z.object({});
