import { createServerClient } from "@supabase/ssr";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import type { NextRequest, NextResponse } from "next/server";

import { getPublicEnv } from "@/lib/env";
import type { Database } from "@/types/supabase";

import { authCookieOptions, isAuthCookie } from "./cookie-options";

export type ProxySession = {
  /** `unknown` : Supabase n'a pas répondu. Ce n'est pas une déconnexion ; la page tranchera. */
  state: "anonymous" | "authenticated" | "unknown";
  /** Reporte sur la réponse les cookies renouvelés ou effacés. */
  apply: (response: NextResponse) => void;
};

type Written = { name: string; value: string; options: object };

/**
 * Renouvelle la session avant le rendu : un composant serveur ne peut pas écrire de cookie. Les
 * cookies renouvelés sont posés sur la requête (pour le rendu en cours) et sur la réponse (pour
 * le navigateur). Sans cookie de session, Supabase n'est pas appelé.
 */
export async function refreshSession(request: NextRequest): Promise<ProxySession> {
  if (!request.cookies.getAll().some(({ name }) => isAuthCookie(name))) {
    return { state: "anonymous", apply: () => {} };
  }

  const written = new Map<string, Written>();
  const cacheHeaders = new Headers();

  const env = getPublicEnv();
  const supabase = createServerClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookieOptions: authCookieOptions(),
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet, headers) => {
        for (const cookie of cookiesToSet) {
          if (cookie.value) request.cookies.set(cookie.name, cookie.value);
          else request.cookies.delete(cookie.name);
          written.set(cookie.name, cookie);
        }
        for (const [key, value] of Object.entries(headers)) cacheHeaders.set(key, value);
      },
    },
  });

  const { data, error } = await supabase.auth.getUser();
  const unreachable = error !== null && (isAuthRetryableFetchError(error) || (error.status ?? 0) >= 500);

  return {
    state: data.user ? "authenticated" : unreachable ? "unknown" : "anonymous",
    apply: (response) => {
      for (const { name, value, options } of written.values()) {
        response.cookies.set(name, value, { ...options, ...authCookieOptions() });
      }
      cacheHeaders.forEach((value, key) => response.headers.set(key, value));
    },
  };
}
