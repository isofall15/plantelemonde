import "server-only";

import { AppError } from "@/lib/security/errors";
import { createAdminSupabase } from "@/lib/supabase/admin";
import type { VisitInput } from "@/lib/validations/visits";
import { countedPageOf, countryOf, deviceOf, isRobot, sourceOf } from "@/lib/visits/classify";

/**
 * Ajoute une page vue aux totaux du jour. Le serveur seul écrit dans ces totaux : le navigateur ne
 * choisit ni la page comptée (liste fermée), ni le pays, ni l'appareil.
 */
export async function recordVisit(input: VisitInput, headers: Headers): Promise<void> {
  const page = countedPageOf(input.path);
  const userAgent = headers.get("user-agent") ?? "";
  if (!page || isRobot(userAgent)) return;

  const { error } = await createAdminSupabase().rpc("count_visit", {
    p_page: page,
    p_visit: input.visit,
    p_visitor: input.visitor,
    p_source: sourceOf(input.from, headers.get("host") ?? ""),
    p_country: countryOf(headers),
    p_device: deviceOf(userAgent),
  });
  if (error) throw new AppError("SERVICE_UNAVAILABLE", { message: "count_visit indisponible", cause: error });
}
