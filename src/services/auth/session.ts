import "server-only";

import { cookies } from "next/headers";

import { getCurrentUser } from "@/lib/auth/current-user";
import { SIGNED_IN_COOKIE } from "@/lib/auth/session-hint";
import { AppError } from "@/lib/security/errors";
import { logger } from "@/lib/security/logger";
import { isAuthCookie } from "@/lib/supabase/cookie-options";
import { createServerSupabase } from "@/lib/supabase/server";

import { authFailure, type Tokens } from "./clients";

// Durée maximale qu'un navigateur accorde à un cookie.
const HINT_MAX_AGE_SECONDS = 400 * 24 * 60 * 60;

/** Pose la session dans les cookies de la réponse. À n'appeler que depuis une action serveur. */
export async function openBrowserSession(tokens: Tokens): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.auth.setSession(tokens);
  if (error) throw authFailure(error);

  (await cookies()).set(SIGNED_IN_COOKIE, "1", {
    httpOnly: false,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: HINT_MAX_AGE_SECONDS,
  });
}

/**
 * Ferme la session de ce navigateur. Les cookies sont effacés même si Supabase Auth ne répond
 * pas : la personne qui se déconnecte d'un téléphone partagé doit en sortir.
 */
export async function closeBrowserSession(): Promise<void> {
  const supabase = await createServerSupabase();
  try {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) logger.warn("auth.sign_out_failed", { error });
  } catch (error) {
    logger.warn("auth.sign_out_failed", { error });
  }

  const store = await cookies();
  for (const { name } of store.getAll()) {
    if (isAuthCookie(name)) store.delete(name);
  }
  store.delete(SIGNED_IN_COOKIE);
}

/**
 * Ferme les sessions de la personne sur tous ses appareils, celui-ci compris. Si Supabase Auth ne
 * répond pas, rien n'est annoncé comme fait : la personne doit savoir qu'elle est encore connectée ailleurs.
 */
export async function closeEverySession(): Promise<void> {
  const supabase = await createServerSupabase();
  const { error } = await supabase.auth.signOut({ scope: "global" });
  if (error) throw authFailure(error);

  await closeBrowserSession();
}

/** De la personne connectée : son identifiant et son prénom, ou `null` pour un visiteur. Rien de plus. */
export async function readAccountSummary(): Promise<{ id: string; firstName: string | null } | null> {
  const user = await getCurrentUser();
  if (!user) return null;

  const supabase = await createServerSupabase();
  const { data, error } = await supabase.from("profiles").select("first_name").eq("id", user.id).maybeSingle();
  if (error) throw new AppError("SERVICE_UNAVAILABLE", { message: "Lecture du profil impossible", cause: error });

  // `id` : la file d'envoi hors ligne vérifie ainsi que la session est bien celle de l'arbre.
  return { id: user.id, firstName: data?.first_name ?? null };
}
