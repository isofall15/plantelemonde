import { Crown, Sprout } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Avatar } from "@/components/ui/avatar";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { podiumPlaces, podiumSignature, type PodiumPlace, type PodiumPlanter } from "@/lib/statistics/podium";
import { cn } from "@/lib/utils/cn";
import { formatNumber } from "@/lib/utils/format";

import { Laurel } from "./laurel";
import { PodiumRefresh } from "./podium-refresh";

// La médaille et la hauteur de la marche suivent le rang : deux ex æquo ont les mêmes.
const medals: Record<number, { leaves: string; disc: string; block: string }> = {
  1: { leaves: "fill-accent stroke-accent", disc: "bg-accent", block: "h-40 md:h-52" },
  2: { leaves: "fill-silver stroke-field", disc: "bg-silver", block: "h-32 md:h-44" },
  3: { leaves: "fill-bronze stroke-bronze", disc: "bg-bronze", block: "h-28 md:h-36" },
};

// La liste se lit 1, 2, 3 ; à l'écran, le premier est au milieu.
const columns: Record<number, string> = { 1: "order-2", 2: "order-1", 3: "order-3" };

function Place({ place }: { place: PodiumPlace }) {
  const t = useTranslations("stats.podium");
  const locale = useLocale();
  const { planter, rank, position } = place;
  const medal = medals[rank]!;
  const name = planter ? planter.name || t("anonymous") : t("free");

  const content: ReactNode = (
    <>
      {rank === 1 && planter && <Crown aria-hidden className="size-8 fill-accent text-dark motion-safe:animate-bob" />}
      <span className="relative flex size-20 items-center justify-center md:size-28">
        <Laurel className={cn("absolute inset-0 size-full", medal.leaves)} />
        <span className={cn("podium-shine flex size-9 items-center justify-center rounded-full text-h3 text-dark md:size-12", medal.disc)}>
          <span className="sr-only">{t("place")} </span>
          {formatNumber(rank, locale)}
        </span>
      </span>
      <span className="line-clamp-2 text-button wrap-anywhere text-dark">{name}</span>
      <span className="text-caption text-gray">
        {planter ? t("trees", { count: planter.trees, total: formatNumber(planter.trees, locale) }) : t("freeHint")}
      </span>
      <span className={cn("podium-block flex w-full items-center justify-center pt-2", medal.block, !planter && "podium-block-free")}>
        {/* La photo, comme une bille posée sur la marche. Le nom est déjà écrit au-dessus. */}
        <span aria-hidden className={cn("podium-sphere relative rounded-full p-1", medal.disc)}>
          {planter ? (
            <Avatar name={name} src={planter.avatar ?? undefined} size={96} className="size-16 border-0 md:size-24" />
          ) : (
            <span className="flex size-16 items-center justify-center rounded-full bg-surface text-primary md:size-24">
              <Sprout className="size-8 md:size-12" />
            </span>
          )}
        </span>
      </span>
    </>
  );

  const stack = "flex w-full flex-col items-center gap-1 text-center";
  return (
    <li data-podium-rank={rank} className={cn("flex min-w-0 motion-safe:animate-rise", columns[position])}>
      {planter ? (
        <Link href={{ pathname: "/profil/[id]", params: { id: planter.id } }} prefetch={false} className={cn(stack, "rounded-lg no-underline")}>
          {content}
        </Link>
      ) : (
        <div className={stack}>{content}</div>
      )}
    </li>
  );
}

type PodiumProps = {
  /** Du premier au troisième. */
  planters: PodiumPlanter[];
  /** Le classement se tient à jour tant que la page est ouverte. */
  live: boolean;
};

/** Les trois premiers planteurs, sur leurs marches. */
export function Podium({ planters, live }: PodiumProps) {
  const t = useTranslations("stats.podium");

  return (
    <section aria-labelledby="podium" className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-col items-center gap-1 text-center">
        <h2 id="podium" className="text-h2">
          {t("title")}
        </h2>
        <p className="text-body text-gray">{t("subtitle")}</p>
      </div>
      <Card className="podium-stage flex flex-col items-center gap-6 overflow-hidden px-2 pt-6 pb-6 md:px-6">
        <ol aria-labelledby="podium" className="grid w-full max-w-2xl grid-cols-3 items-end gap-2 md:gap-4">
          {podiumPlaces(planters).map((place) => (
            <Place key={place.planter?.id ?? place.position} place={place} />
          ))}
        </ol>
        <Link href="/planter" prefetch={false} className={buttonVariants({ size: "lg" })}>
          <Sprout aria-hidden className="size-5 shrink-0" />
          {t("join")}
        </Link>
      </Card>
      {live && <PodiumRefresh signature={podiumSignature(planters)} />}
    </section>
  );
}
