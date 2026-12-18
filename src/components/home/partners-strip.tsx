import { ArrowRight, Handshake, Mail } from "lucide-react";
import { useTranslations } from "next-intl";

import { PageSection } from "@/components/layout/page-section";
import { PartnerLogo } from "@/components/partners/partner-logo";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Link } from "@/i18n/navigation";
import type { Partner } from "@/lib/partners/types";

/** Au-delà, la page Partenaires prend le relais. */
const SHOWN = 8;

export function PartnersStrip({ partners }: { partners: readonly Partner[] | null }) {
  const t = useTranslations("home.partners");

  return (
    <PageSection id="partenaires" title={t("title")} subtitle={t("subtitle")}>
      {partners?.length ? (
        <>
          <ul className="grid w-full max-w-4xl grid-cols-2 gap-4 md:grid-cols-4">
            {partners.slice(0, SHOWN).map((partner) => (
              <li key={partner.id} className="min-w-0">
                <PartnerLogo partner={partner} />
              </li>
            ))}
          </ul>
          <Link href="/partenaires" prefetch={false} className={buttonVariants({ variant: "secondary" })}>
            {t("all")}
            <ArrowRight aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
          </Link>
        </>
      ) : (
        <EmptyState
          icon={Handshake}
          title={t("emptyTitle")}
          description={t("emptyText")}
          action={
            <Link href="/contact" prefetch={false} className={buttonVariants({ variant: "secondary" })}>
              <Mail aria-hidden className="size-5 shrink-0" />
              {t("write")}
            </Link>
          }
        />
      )}
    </PageSection>
  );
}
