import { Phone } from "lucide-react";
import { useTranslations } from "next-intl";

import { PageIcon } from "@/components/layout/page-icon";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SpeakButton } from "@/components/ui/speak-button";
import { SponsorIcon } from "@/components/ui/sponsor-icon";
import { MAIN_CONTENT_ID } from "@/constants/navigation";
import { phoneHref } from "@/lib/utils/contact";

import { DonateForm } from "./donate-form";
import { DonateMessages } from "./donate-messages";

/** La page de don, dans l'ordre de l'ancienne : un cœur, le titre, une phrase, puis le formulaire. */
export function DonateScreen({ open }: { open: boolean }) {
  const t = useTranslations("donate");

  return (
    <div className="page-ambiance flex flex-1 flex-col">
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="container-page flex flex-1 flex-col items-center py-8 outline-none motion-safe:animate-rise md:py-10"
      >
        <Card className="flex w-full max-w-2xl flex-col items-center gap-6 p-5 md:p-8">
          <div className="flex flex-col items-center gap-3 text-center">
            <PageIcon icon={SponsorIcon} />
            <h1 className="text-h1">{t("title")}</h1>
            <p className="text-body text-gray text-balance">{t("lead")}</p>
            <SpeakButton text={t("speech")} label={t("listen")} stopLabel={t("stopListening")} className="size-14" />
          </div>

          {open ? (
            <DonateMessages>
              <DonateForm />
            </DonateMessages>
          ) : (
            <div className="flex w-full flex-col items-center gap-4">
              <Alert variant="info" title={t("closed")} className="w-full">
                <p>{t("closedText")}</p>
              </Alert>
              <a href={phoneHref} className={buttonVariants({ size: "lg" })}>
                <Phone aria-hidden className="size-6 shrink-0" />
                {t("call")}
              </a>
            </div>
          )}
        </Card>
      </main>
    </div>
  );
}
