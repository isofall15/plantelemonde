import { RealtimeClient } from "@supabase/realtime-js";

import { getPublicEnv } from "@/lib/env";

/**
 * Le temps réel seul, avec la clé anonyme, pour la cloche. `@supabase/supabase-js` embarquerait
 * aussi la connexion, la base et le stockage, dont le navigateur n'a pas besoin : près de 70 Ko
 * de plus, et le code qui manie les jetons de session.
 */
export function createRealtime(): RealtimeClient {
  const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: key } = getPublicEnv();
  // La même adresse et les mêmes réglages que ceux de `supabase-js`.
  const address = new URL("realtime/v1", url.endsWith("/") ? url : `${url}/`);
  address.protocol = address.protocol.replace("http", "ws");
  return new RealtimeClient(address.href, { params: { apikey: key }, accessToken: async () => key });
}
