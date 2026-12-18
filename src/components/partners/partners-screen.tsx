import { Handshake, Mail } from "lucide-react";
import { useTranslations } from "next-intl";

import { PageIcon } from "@/components/layout/page-icon";
import { PageSection } from "@/components/layout/page-section";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { MAIN_CONTENT_ID } from "@/constants/navigation";
import { Link } from "@/i18n/navigation";
import { partnerCategories, type Partner } from "@/lib/partners/types";

import { PartnerCard } from "./partner-card";

export function PartnersScreen({ partners }: { partners: readonly Partner[] | null }) {
  const t = useTranslations("partners");
  const pages = useTranslations("pages");

  const write = (
    <Link href="/contact" prefetch={false} className={buttonVariants()}>
      <Mail aria-hidden className="size-5 shrink-0" />
      {t("write")}
    </Link>
  );

  return (
    <div className="page-ambiance flex flex-1 flex-col">
      <main id={MAIN_CONTENT_ID} tabIndex={-1} className="container-page flex flex-1 flex-col items-center outline-none motion-safe:animate-rise">
        <div className="flex max-w-2xl flex-col items-center gap-4 py-12 text-center">
          <PageIcon icon={Handshake} />
          <h1 className="text-h1">{pages("partners.title")}</h1>
          <p className="text-h3 text-primary text-balance">{t("lead")}</p>
        </div>

        {partners === null && <Alert variant="warning" title={t("unavailable")} />}

        {partners?.length === 0 && (
          <div className="section-y">
            <EmptyState icon={Handshake} title={t("emptyTitle")} description={t("emptyText")} action={write} />
          </div>
        )}

        {Boolean(partners?.length) &&
          partnerCategories.map((category) => {
            const members = partners!.filter((partner) => partner.category === category);
            return (
              <PageSection key={category} id={`categorie-${category}`} title={t(`categories.${category}`)}>
                {members.length ? (
                  <ul className="grid w-full gap-6 sm:grid-cols-2 lg:grid-cols-3">
                    {members.map((partner) => (
                      <li key={partner.id} className="min-w-0">
                        <PartnerCard partner={partner} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-body text-gray">{t("emptyCategory")}</p>
                )}
              </PageSection>
            );
          })}

        {Boolean(partners?.length) && (
          <Card className="mb-12 flex w-full max-w-2xl flex-col items-center gap-4 text-center">
            <h2 className="text-h3">{t("joinTitle")}</h2>
            <p className="text-body text-gray">{t("joinText")}</p>
            {write}
          </Card>
        )}
      </main>
      <div aria-hidden className="scenery" />
    </div>
  );
}
