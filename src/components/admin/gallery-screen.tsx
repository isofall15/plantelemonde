import { useLocale, useTranslations } from "next-intl";

import { ClientMessages } from "@/components/layout/client-messages";
import { formatDate } from "@/lib/utils/format";
import type { GalleryEntry } from "@/services/admin/gallery";
import { setPhotoVisibilityAction } from "@/services/admin/content-actions";
import type { Page } from "@/services/admin/list";

import { ActionButton } from "./action-button";
import { AdminShell } from "./admin-shell";
import { FilterTabs, RecordCard, RecordList } from "./list-parts";

type GalleryScreenProps = { page: Page<GalleryEntry>; state: "visible" | "masquee"; admin: boolean };

/** Les photos des arbres publiés : les masquer ou les montrer de nouveau. */
export function GalleryScreen({ page, state, admin }: GalleryScreenProps) {
  const t = useTranslations("admin.gallery");
  const locale = useLocale();
  const href = (etat: "visible" | "masquee", suite?: string) => ({
    pathname: "/admin/galerie" as const,
    query: { etat, ...(suite ? { suite } : {}) },
  });

  return (
    <AdminShell title={t("title")} current="gallery" admin={admin}>
      <FilterTabs
        label={t("title")}
        items={(["visible", "masquee"] as const).map((etat) => ({
          href: href(etat),
          text: t(`tabs.${etat}`),
          active: state === etat,
        }))}
      />
      <ClientMessages namespaces={["admin"]}>
        <RecordList empty={t("empty")} count={page.items.length} next={page.nextCursor ? href(state, page.nextCursor) : null}>
          {page.items.map((photo) => (
            <RecordCard
              key={photo.id}
              title={photo.tree}
              image={photo.photoUrl}
              lines={[[photo.city, photo.country].filter(Boolean).join(", "), t("declared", { date: formatDate(photo.declaredAt, locale) })]}
            >
              <ActionButton
                action={setPhotoVisibilityAction}
                input={{ id: photo.id, hidden: !photo.hidden }}
                label={t(photo.hidden ? "show" : "hide")}
                icon={photo.hidden ? "show" : "hide"}
                title={t(photo.hidden ? "showTitle" : "hideTitle")}
                description={photo.hidden ? undefined : t("hideDescription")}
                destructive={!photo.hidden}
                reasonLabel={t("reason")}
              />
            </RecordCard>
          ))}
        </RecordList>
      </ClientMessages>
    </AdminShell>
  );
}
