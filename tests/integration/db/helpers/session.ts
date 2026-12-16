import { createServerClient } from "@supabase/ssr";
import { expect, inject, vi } from "vitest";

import { PASSWORD, trustedAuth, type Actor } from "./db";

export type Cookie = { name: string; value: string };

/** Ouvre une vraie session et rend ses cookies, tels que le navigateur les enverrait. */
export async function sessionOf(actor: Actor): Promise<Cookie[]> {
  const config = inject("supabase");
  const jar = new Map<string, string>();
  const client = createServerClient(config.apiUrl, config.anonKey, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (list) => {
        for (const { name, value } of list) jar.set(name, value);
      },
    },
  });
  const signedIn = await trustedAuth().signInWithPassword({ email: actor.email, password: PASSWORD });
  if (signedIn.error) throw signedIn.error;
  const { error } = await client.auth.setSession(signedIn.data.session);
  if (error) throw error;
  await vi.waitFor(() => expect(jar.size).toBeGreaterThan(0));
  return [...jar].map(([name, value]) => ({ name, value }));
}
