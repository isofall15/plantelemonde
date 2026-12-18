// Retire le jeu de démonstration : la base locale redevient celle que les autres tests attendent.
import { execFileSync } from "node:child_process";

import { localSupabase } from "../e2e/helpers/session";

export default function teardown() {
  const supabase = localSupabase();
  if (!supabase) return;
  execFileSync(process.execPath, ["scripts/perf/seed.mjs", "--clean"], {
    env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: supabase.url, SUPABASE_SERVICE_ROLE_KEY: supabase.serviceRoleKey },
    stdio: "inherit",
  });
}
