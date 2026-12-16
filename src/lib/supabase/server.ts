import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import { getPublicEnv } from "@/lib/env";
import type { Database } from "@/types/supabase";

import { authCookieOptions } from "./cookie-options";

/**
 * Client des composants serveur, des routes et des actions : clé anonyme et session lue dans
 * les cookies de la requête. La RLS s'applique. À créer à chaque requête, jamais à partager.
 */
export async function createServerSupabase() {
  const env = getPublicEnv();
  const store = await cookies();

  return createServerClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookieOptions: authCookieOptions(),
    cookies: {
      getAll: () => store.getAll(),
      setAll: (cookiesToSet) => {
        try {
          for (const { name, value, options } of cookiesToSet) {
            store.set(name, value, { ...options, ...authCookieOptions() });
          }
        } catch {
          // Dans un composant serveur, les cookies sont en lecture seule. Ce n'est pas une
          // erreur : le proxy rafraîchit la session avant le rendu.
        }
      },
    },
  });
}
