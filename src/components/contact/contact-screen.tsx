import { Mail, Phone } from "lucide-react";
import { useTranslations } from "next-intl";

import { PageIcon } from "@/components/layout/page-icon";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SpeakButton } from "@/components/ui/speak-button";
import { MAIN_CONTENT_ID } from "@/constants/navigation";
import type { Block } from "@/lib/content/blocks";
import { phoneHref } from "@/lib/utils/contact";

import { ContactDetails } from "./contact-details";
import { ContactForm } from "./contact-form";
import { ContactMessages } from "./contact-messages";

/** La page Contact : appeler d'abord, pour qui n'écrit pas ; puis les coordonnées et le formulaire. */
export function ContactScreen({ hours = [] }: { hours?: readonly Block[] }) {
  const t = useTranslations("contact");
  const pages = useTranslations("pages");

  return (
    <div className="page-ambiance flex flex-1 flex-col">
      <main id={MAIN_CONTENT_ID} tabIndex={-1} className="container-page flex flex-1 flex-col items-center gap-10 py-10 outline-none motion-safe:animate-rise">
        <div className="flex max-w-2xl flex-col items-center gap-4 text-center">
          <PageIcon icon={Mail} />
          <h1 className="text-h1">{pages("contact.title")}</h1>
          <p className="text-h3 text-primary text-balance">{t("lead")}</p>
          <div className="flex items-center gap-3">
            <a href={phoneHref} className={buttonVariants({ size: "lg" })}>
              <Phone aria-hidden className="size-6 shrink-0" />
              {t("call")}
            </a>
            <SpeakButton text={t("speech")} label={t("listen")} stopLabel={t("stopListening")} className="size-14" />
          </div>
        </div>

        <div className="grid w-full max-w-4xl items-start gap-6 lg:grid-cols-[2fr_3fr]">
          <Card className="p-5 md:p-6">
            <section aria-labelledby="coordonnees" className="flex flex-col gap-5">
              <h2 id="coordonnees" className="text-h3">
                {t("detailsTitle")}
              </h2>
              <ContactDetails hours hoursText={hours} />
            </section>
          </Card>
          <Card className="p-5 md:p-6">
            <section aria-labelledby="ecrire" className="flex flex-col gap-5">
              <h2 id="ecrire" className="text-h3">
                {t("formTitle")}
              </h2>
              <ContactMessages>
                <ContactForm />
              </ContactMessages>
            </section>
          </Card>
        </div>
      </main>
    </div>
  );
}
