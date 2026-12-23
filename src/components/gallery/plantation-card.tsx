import { CalendarDays, Heart, MapPin, MessageCircle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { Avatar } from "@/components/ui/avatar";
import { MediaFrame } from "@/components/ui/media-frame";
import { cardImageSizes } from "@/constants/gallery";
import { Link } from "@/i18n/navigation";
import { photoVariants } from "@/lib/gallery/images";
import type { GalleryCard } from "@/lib/gallery/types";
import { totalReactions } from "@/lib/social/types";
import { formatDate } from "@/lib/utils/format";

type PlantationCardProps = {
  card: GalleryCard;
  /** La première photo de la page : chargée tout de suite, les autres au défilement. */
  priority?: boolean;
};

/**
 * Un arbre dans la galerie : sa photo (4/3, coins de 16 px), l'espèce, le lieu, la date, son
 * message coupé à la fin d'un mot, et son planteur, qui mène à son profil. Sans état ni script :
 * le serveur la dessine, et le navigateur la réutilise pour les arbres qu'il charge ensuite.
 */
export function PlantationCard({ card, priority = false }: PlantationCardProps) {
  const t = useTranslations("gallery.card");
  const locale = useLocale();
  const place = [card.city, card.country].filter(Boolean).join(", ");
  const planter = card.planter;
  const name = planter?.name || t("anonymous");

  return (
    <article className="flex h-full flex-col overflow-hidden rounded-lg border border-border bg-surface text-dark shadow-card">
      <MediaFrame
        src={card.photo.thumbnail.src}
        variants={photoVariants(card.photo)}
        sizes={cardImageSizes}
        alt={t("photo", { tree: card.tree, place })}
        ratio="4/3"
        width={card.photo.width}
        height={card.photo.height}
        priority={priority}
        placeholderColor={card.photo.color}
        className="rounded-none border-0 border-b border-border"
      />
      <div className="flex flex-1 flex-col gap-3 p-4">
        <h3 className="text-button break-words">{card.tree}</h3>
        <p className="flex items-start gap-2 text-caption text-gray">
          <MapPin aria-hidden className="mt-0.5 size-5 shrink-0" />
          <span className="min-w-0 break-words">{place}</span>
        </p>
        <p className="flex items-center gap-2 text-caption text-gray">
          <CalendarDays aria-hidden className="size-5 shrink-0" />
          <time dateTime={card.plantedOn}>{formatDate(card.plantedOn, locale)}</time>
        </p>
        {card.message && <p className="line-clamp-4 text-caption break-words text-dark">{card.message}</p>}
        {/* Rien à y mettre : un bloc vide garderait son espacement au bas de la carte. */}
        {(card.social || planter) && (
          <div className="mt-auto flex flex-col gap-3">
            {card.social && (
              <Link
                href={{ pathname: "/galerie/arbre/[id]", params: { id: card.id } }}
                prefetch={false}
                className="flex min-h-12 flex-wrap items-center gap-x-4 gap-y-1 border-t border-border pt-3 text-caption text-dark no-underline hover:text-primary"
                data-card-social
              >
                <span className="flex items-center gap-1">
                  <Heart aria-hidden className="size-5 shrink-0 text-primary" />
                  <span aria-hidden>{totalReactions(card.social)}</span>
                  <span className="sr-only">{t("reactions", { count: totalReactions(card.social) })}</span>
                </span>
                <span className="flex items-center gap-1">
                  <MessageCircle aria-hidden className="size-5 shrink-0 text-primary" />
                  <span aria-hidden>{card.social.comments}</span>
                  <span className="sr-only">{t("comments", { count: card.social.comments })}</span>
                </span>
                <span className="ms-auto text-button text-primary">{t("open")}</span>
              </Link>
            )}
            {planter && (
              // Le lien porte le nom de la personne, rien d'autre : la photo est décorative ici, et un
              // `aria-label` qui n'aurait pas ce nom en entier contredirait ce que l'écran affiche.
              <Link
                href={{ pathname: "/profil/[id]", params: { id: planter.id } }}
                prefetch={false}
                className="flex items-center gap-3 border-t border-border pt-3 text-dark no-underline hover:text-primary"
              >
                <span aria-hidden className="shrink-0">
                  <Avatar name={name} {...(planter.avatar ? { src: planter.avatar } : {})} size={48} />
                </span>
                <span className="min-w-0 text-button break-words">{name}</span>
              </Link>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
