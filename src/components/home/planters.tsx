import { UserRound } from "lucide-react";
import { useTranslations } from "next-intl";

import { PageSection } from "@/components/layout/page-section";
import { Avatar } from "@/components/ui/avatar";
import { EmptyState } from "@/components/ui/empty-state";
import { Link } from "@/i18n/navigation";
import type { FeaturedPlanter } from "@/lib/gallery/types";

/** Des planteurs : leur photo et leur nom, qui mènent à leur profil. */
export function Planters({ planters }: { planters: readonly FeaturedPlanter[] | null }) {
  const t = useTranslations("home.planters");

  return (
    <PageSection id="planteurs" title={t("title")} subtitle={t("subtitle")}>
      {planters?.length ? (
        <ul className="grid w-full grid-cols-3 gap-4 md:grid-cols-4 lg:grid-cols-6">
          {planters.map((planter) => {
            const name = planter.name || t("anonymous");
            return (
              <li key={planter.id} className="min-w-0">
                <Link
                  href={{ pathname: "/profil/[id]", params: { id: planter.id } }}
                  prefetch={false}
                  className="flex h-full min-h-12 flex-col items-center gap-2 rounded-lg p-2 text-center text-dark no-underline hover:bg-primary-soft"
                >
                  {/* Le nom est écrit juste dessous : la photo n'a pas à le redire. */}
                  <span aria-hidden>
                    <Avatar name={name} {...(planter.avatar ? { src: planter.avatar } : {})} size={64} />
                  </span>
                  <span className="max-w-full text-button break-words">{name}</span>
                  <span className="text-caption text-gray">{t("trees", { count: planter.trees })}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState icon={UserRound} title={t("emptyTitle")} description={t("emptyText")} />
      )}
    </PageSection>
  );
}
