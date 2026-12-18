import { ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";

import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { Partner } from "@/lib/partners/types";
import { cn } from "@/lib/utils/cn";

import { PartnerLogo } from "./partner-logo";

export function PartnerCard({ partner }: { partner: Partner }) {
  const t = useTranslations("partners");

  return (
    <Card className="flex h-full flex-col gap-4 p-4">
      <PartnerLogo partner={partner} decorative />
      <h3 className="text-h3 break-words">{partner.name}</h3>
      <p className="text-body break-words text-gray">{partner.description}</p>
      {partner.website && (
        <a
          href={partner.website}
          rel="noopener noreferrer"
          target="_blank"
          className={cn(buttonVariants({ variant: "secondary" }), "mt-auto")}
        >
          <ExternalLink aria-hidden className="size-5 shrink-0" />
          {t("visit")}
          <span className="sr-only"> {t("newTab")}</span>
        </a>
      )}
    </Card>
  );
}
