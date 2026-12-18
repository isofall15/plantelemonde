import { CalendarDays, MapPin, TreeDeciduous } from "lucide-react";
import { getFormatter, getTranslations } from "next-intl/server";

import { Avatar } from "@/components/ui/avatar";
import type { PublicProfile } from "@/lib/gallery/types";

/** Ce que la personne accepte de montrer : photo, nom, lieu, quelques mots, ses arbres, depuis quand. */
export async function ProfileHeader({ profile }: { profile: PublicProfile }) {
  const t = await getTranslations("publicProfile");
  const format = await getFormatter();
  const place = [profile.city, profile.country].filter(Boolean).join(", ");
  const name = profile.name || t("anonymous");
  // « décembre 2026 » : le mois suffit, le jour d'inscription n'a pas à être public.
  const joined = format.dateTime(new Date(`${profile.joinedOn}T00:00:00Z`), {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  return (
    <header className="flex flex-col items-center gap-4 rounded-lg border border-border bg-surface p-6 text-center shadow-card md:flex-row md:items-start md:gap-6 md:text-start">
      <Avatar name={name} {...(profile.avatar ? { src: profile.avatar } : {})} size={96} />
      <div className="flex min-w-0 flex-col items-center gap-3 md:items-start">
        <h1 className="text-h2 break-words">{name}</h1>
        <ul className="flex flex-col items-center gap-1 text-caption text-gray md:items-start">
          {place && (
            <li className="flex items-center gap-2">
              <MapPin aria-hidden className="size-5 shrink-0" />
              <span className="break-words">{place}</span>
            </li>
          )}
          <li className="flex items-center gap-2">
            <TreeDeciduous aria-hidden className="size-5 shrink-0" />
            {t("trees", { count: profile.trees })}
          </li>
          <li className="flex items-center gap-2">
            <CalendarDays aria-hidden className="size-5 shrink-0" />
            {t("joined", { date: joined })}
          </li>
        </ul>
        {profile.bio && <p className="max-w-prose text-body break-words whitespace-pre-line">{profile.bio}</p>}
      </div>
    </header>
  );
}
