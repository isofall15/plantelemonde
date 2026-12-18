import { Share2, ShieldCheck, Sprout } from "lucide-react";
import { useTranslations } from "next-intl";

import { PageSection } from "@/components/layout/page-section";
import { Card } from "@/components/ui/card";

const steps = [
  { key: "plant", icon: Sprout },
  { key: "share", icon: Share2 },
  { key: "protect", icon: ShieldCheck },
] as const;

/** La mission en trois gestes, chacun reconnaissable à son pictogramme. */
export function Mission() {
  const t = useTranslations("home.mission");

  return (
    <PageSection id="mission" title={t("title")} subtitle={t("subtitle")}>
      <ul className="grid w-full gap-6 md:grid-cols-3">
        {steps.map(({ key, icon: Icon }) => (
          <li key={key}>
            <Card className="flex h-full flex-col items-center gap-4 text-center">
              <span aria-hidden className="flex size-20 items-center justify-center rounded-full bg-primary-soft text-primary">
                <Icon className="size-10" />
              </span>
              <h3 className="text-h3">{t(`${key}.title`)}</h3>
              <p className="text-body text-gray">{t(`${key}.text`)}</p>
            </Card>
          </li>
        ))}
      </ul>
    </PageSection>
  );
}
