import { ArrowLeft, ImageOff } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { WriteButton } from "@/components/dashboard/write-button";
import { ClientMessages } from "@/components/layout/client-messages";
import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import { features } from "@/constants/features";
import { MAIN_CONTENT_ID } from "@/constants/navigation";
import { Link } from "@/i18n/navigation";
import type { GalleryPage, PublicProfile } from "@/lib/gallery/types";

import { GalleryFeed } from "./gallery-feed";
import { GalleryGrid } from "./gallery-grid";
import { ProfileHeader } from "./profile-header";

type ProfileScreenProps = {
  profile: PublicProfile;
  /** Les premiers arbres de la personne, ou `null` si la base était injoignable au moment du build. */
  page: GalleryPage | null;
  /** Données structurées, déjà sérialisées et rendues sûres pour une balise `<script>`. */
  structuredData: string;
};

/** Le profil public d'un planteur et la liste de ses arbres approuvés. */
export async function ProfileScreen({ profile, page, structuredData }: ProfileScreenProps) {
  const t = await getTranslations("publicProfile");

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

        <ProfileHeader profile={profile} />

        {/* Page publique : seulement les textes du bouton et de son dialogue. */}
        {features.messaging && (
          <ClientMessages
            namespaces={[
              "messaging.anonymous",
              "messaging.new",
              "messaging.input",
              "messaging.errors",
            ]}
          >
            <WriteButton
              recipient={{ name: profile.name, avatar: profile.avatar }}
              opening={{ recipient_id: profile.id }}
              here={{ pathname: "/profil/[id]", params: { id: profile.id } }}
            />
          </ClientMessages>
        )}

        <section aria-labelledby="profile-trees" className="flex flex-col gap-6">
          <h2 id="profile-trees" className="text-h3">
            {t("listTitle")}
          </h2>
          <ClientMessages namespaces={["gallery"]}>
            <GalleryFeed serverCursor={page?.nextCursor ?? null} nextPage={null} planter={profile.id}>
              {page === null ? (
                <Alert variant="warning" title={t("unavailable")} />
              ) : page.items.length === 0 ? (
                <EmptyState icon={ImageOff} title={t("noPhotos.title")} description={t("noPhotos.description")} />
              ) : (
                <GalleryGrid cards={page.items} priority />
              )}
            </GalleryFeed>
          </ClientMessages>
        </section>
      </main>
      {/* React échapperait le JSON en entités HTML : `structuredData` est déjà sûr (serializeStructuredData). */}
      {/* eslint-disable-next-line react/no-danger */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredData }} />
    </div>
  );
}
