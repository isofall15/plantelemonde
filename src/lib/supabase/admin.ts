import "server-only";

import { createClient } from "@supabase/supabase-js";

import { getPublicEnv } from "@/lib/env";
import { getServerEnv } from "@/lib/env.server";
import type { Database } from "@/types/supabase";

/**
 * Client Service Role : il contourne la RLS. Importable depuis `src/services/` seulement
 * (règle ESLint), et seulement pour ce que la RLS ne permet pas de faire.
 */
export function createAdminSupabase() {
  return createClient<Database>(
    getPublicEnv().NEXT_PUBLIC_SUPABASE_URL,
    getServerEnv().SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } },
  );
}
