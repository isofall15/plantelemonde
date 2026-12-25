import { ArrowLeft, CalendarDays, MapPin } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";

import { ClientMessages } from "@/components/layout/client-messages";
import { TreeSocial } from "@/components/plantations/tree-social";
import { Avatar } from "@/components/ui/avatar";
import { MediaFrame } from "@/components/ui/media-frame";
import { sheetImageSizes } from "@/constants/gallery";
import { MAIN_CONTENT_ID } from "@/constants/navigation";
import { Link } from "@/i18n/navigation";
import { photoVariants } from "@/lib/gallery/images";
import type { GalleryCard } from "@/lib/gallery/types";
import { formatDate } from "@/lib/utils/format";

/** La fiche publique d'un arbre : sa photo, son histoire, puis ce que les autres en disent. */
export async function TreeScreen({ tree }: { tree: GalleryCard }) {
  const t = await getTranslations("gallery.tree");
  const gallery = await getTranslations("gallery.card");
  const locale = await getLocale();
  const place = [tree.city, tree.country].filter(Boolean).join(", ");
  const planter = tree.planter;
  const name = planter?.name || gallery("anonymous");

  return (
    <div className="page-ambiance flex flex-1 flex-col">
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="container-page flex flex-1 flex-col gap-8 py-8 outline-none motion-safe:animate-rise"
      >
        <Link href="/galerie" className="inline-flex min-h-12 items-center gap-2 self-start text-button">
          <ArrowLeft aria-hidden className="size-5 rtl:rotate-180" />
          {t("back")}
        </Link>

        <div className="mx-auto flex w-full max-w-2xl flex-col gap-8">
          <article className="flex flex-col overflow-hidden rounded-lg border border-border bg-surface shadow-card">
            <MediaFrame
              src={tree.photo.medium.src}
              variants={photoVariants(tree.photo)}
              sizes={sheetImageSizes}
              alt={gallery("photo", { tree: tree.tree, place })}
              ratio="4/3"
              width={tree.photo.width}
              height={tree.photo.height}
              priority
              placeholderColor={tree.photo.color}
              className="rounded-none border-0 border-b border-border"
            />
            <div className="flex flex-col gap-4 p-4 md:p-6">
              <h1 className="text-h2 break-words">{tree.tree}</h1>
              <p className="flex items-start gap-2 text-body text-gray">
                <MapPin aria-hidden className="mt-0.5 size-5 shrink-0" />
                <span className="min-w-0 break-words">{place}</span>
              </p>
              <p className="flex items-center gap-2 text-body text-gray">
                <CalendarDays aria-hidden className="size-5 shrink-0" />
                <time dateTime={tree.plantedOn}>{formatDate(tree.plantedOn, locale)}</time>
              </p>
              {tree.message && <p className="text-body break-words whitespace-pre-line">{tree.message}</p>}
              {planter && (
                <div className="flex flex-col gap-2 border-t border-border pt-4">
                  <p className="text-caption text-gray">{t("plantedBy")}</p>
                  <Link
                    href={{ pathname: "/profil/[id]", params: { id: planter.id } }}
                    prefetch={false}
                    className="flex min-h-12 items-center gap-3 text-dark no-underline hover:text-primary"
                  >
                    <span aria-hidden className="shrink-0">
                      <Avatar name={name} {...(planter.avatar ? { src: planter.avatar } : {})} size={48} />
                    </span>
                    <span className="min-w-0 text-button break-words">{name}</span>
                  </Link>
                </div>
              )}
            </div>
          </article>

          {tree.social && (
            <ClientMessages namespaces={["social", "auth.captcha"]}>
              <TreeSocial plantationId={tree.id} initial={tree.social} />
            </ClientMessages>
          )}
        </div>
      </main>
    </div>
  );
}
