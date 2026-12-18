import { CalendarDays, MapPin, TreeDeciduous } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { MediaFrame } from "@/components/ui/media-frame";
import { Link } from "@/i18n/navigation";
import { formatDate } from "@/lib/utils/format";
import type { PlantationSummary } from "@/services/dashboard/plantations";

import { StatusBadge } from "./status";

export const placeOf = ({ city, country }: Pick<PlantationSummary, "city" | "country">) =>
  [city, country].filter(Boolean).join(", ");

function Photo({ plantation }: { plantation: PlantationSummary }) {
  const t = useTranslations("dashboard.trees");
  const { photo } = plantation;

  if (!photo) {
    return (
      <span aria-hidden className="flex aspect-4/3 w-full items-center justify-center bg-primary-soft text-primary">
        <TreeDeciduous className="size-16" />
      </span>
    );
  }
  return (
    <MediaFrame
      src={photo.thumbnailUrl}
      variants={[
        { src: photo.thumbnailUrl, width: 480 },
        { src: photo.mediumUrl, width: 960 },
      ]}
      sizes="(min-width: 640px) 20rem, 150px"
      alt={t("photoAlt", { tree: plantation.tree })}
      ratio="4/3"
      width={photo.width}
      height={photo.height}
      className="rounded-none border-0"
    />
  );
}

/** Un arbre dans une liste. Toute la carte mène à sa fiche. */
export function PlantationCard({ plantation }: { plantation: PlantationSummary }) {
  const locale = useLocale();

  return (
    <Link
      href={{ pathname: "/dashboard/plantations/[id]", params: { id: plantation.id } }}
      prefetch={false}
      className="flex w-full flex-col overflow-hidden rounded-lg border border-border bg-surface text-dark no-underline shadow-card transition-colors hover:border-primary"
    >
      <Photo plantation={plantation} />
      <span className="flex flex-col items-start gap-2 p-4">
        <StatusBadge status={plantation.status} />
        <span className="text-button break-words">{plantation.tree}</span>
        <span className="flex items-center gap-2 text-caption text-gray">
          <CalendarDays aria-hidden className="size-5 shrink-0" />
          {formatDate(plantation.plantedOn, locale)}
        </span>
        <span className="flex items-center gap-2 text-caption text-gray">
          <MapPin aria-hidden className="size-5 shrink-0" />
          <span className="min-w-0 break-words">{placeOf(plantation)}</span>
        </span>
      </span>
    </Link>
  );
}
