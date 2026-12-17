import "server-only";

import { cookies } from "next/headers";

import type { Locale } from "@/i18n/locales";
import { routing } from "@/i18n/routing";
import { AppError } from "@/lib/security/errors";
import { createServerSupabase } from "@/lib/supabase/server";
import type { UpdateProfileRequest } from "@/lib/validations/profile";
import { fromDatabase } from "@/services/plantations/errors";

import { avatarUrl } from "./avatar";

/** Le profil de la personne connectée, tel que ses réglages l'affichent. */
export type OwnProfile = {
  firstName: string | null;
  lastName: string | null;
  countryCode: string | null;
  city: string | null;
  bio: string | null;
  /** Langue préférée enregistrée. */
  locale: string;
  avatarUrl: string | null;
};

export async function getOwnProfile(userId: string): Promise<OwnProfile> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("profiles")
    .select("first_name, last_name, country_code, city, bio, locale, avatar_path")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw fromDatabase(error);
  if (!data) throw new AppError("NOT_FOUND");

  return {
    firstName: data.first_name,
    lastName: data.last_name,
    countryCode: data.country_code,
    city: data.city,
    bio: data.bio,
    locale: data.locale,
    avatarUrl: data.avatar_path ? avatarUrl(data.avatar_path) : null,
  };
}

/** Enregistre les champs modifiables du profil. Les colonnes sont nommées une à une. */
export async function updateOwnProfile(userId: string, input: UpdateProfileRequest): Promise<void> {
  const supabase = await createServerSupabase();
  const { data, error } = await supabase
    .from("profiles")
    .update({
      first_name: input.firstName,
      last_name: input.lastName,
      country_code: input.countryCode,
      city: input.city,
      bio: input.bio,
      locale: input.locale,
    })
    .eq("id", userId)
    .select("id");
  if (error) throw fromDatabase(error);
  if (data.length === 0) throw new AppError("FORBIDDEN", { message: "profil non modifiable" });
}

/** Retient la langue choisie pour les prochaines visites, comme le fait le sélecteur de langue. */
export async function rememberLocale(locale: Locale): Promise<void> {
  const { localeCookie } = routing;
  if (typeof localeCookie !== "object" || !localeCookie.name) return;

  const { name, ...options } = localeCookie;
  (await cookies()).set(name, locale, { path: "/", ...options });
}
