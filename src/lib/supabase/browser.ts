import { createBrowserClient } from "@supabase/ssr";

import { getPublicEnv } from "@/lib/env";
import type { Database } from "@/types/supabase";

/**
 * Client des composants clients, avec la clé anonyme.
 *
 * Les cookies de session sont HttpOnly : ce client ne voit pas la session et agit en visiteur
 * anonyme. Tout ce qui demande l'identité de la personne passe par le serveur.
 */
export function createBrowserSupabase() {
  const env = getPublicEnv();
  return createBrowserClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}
