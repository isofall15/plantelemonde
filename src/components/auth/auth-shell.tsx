import { Phone, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { PageIcon } from "@/components/layout/page-icon";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SpeakButton } from "@/components/ui/speak-button";
import { MAIN_CONTENT_ID } from "@/constants/navigation";
import { CONTACT } from "@/constants/site";
import { cn } from "@/lib/utils/cn";

type AuthShellProps = {
  icon: LucideIcon;
  title: string;
  lead: string;
  /** Consignes de l'écran, lues à voix haute par le bouton d'écoute. */
  speech: string;
  /** Le formulaire. */
  children: ReactNode;
};

/** Gabarit des pages d'authentification : un seul objectif par écran, et de l'aide à portée. */
export function AuthShell({ icon, title, lead, speech, children }: AuthShellProps) {
  const t = useTranslations("auth");

  return (
    <div className="page-ambiance flex flex-1 flex-col">
      <main
        id={MAIN_CONTENT_ID}
        tabIndex={-1}
        className="container-page flex flex-1 flex-col items-center justify-center py-8 outline-none"
      >
        <div className="flex w-full max-w-md flex-col gap-6 motion-safe:animate-rise">
          <div className="flex flex-col items-center gap-3 text-center">
            <PageIcon icon={icon} />
            <h1 className="text-h2">{title}</h1>
            <p className="text-body text-primary">{lead}</p>
            <SpeakButton text={speech} label={t("listen")} stopLabel={t("stopListening")} className="size-14" />
          </div>
          <Card className="p-4 md:p-6">{children}</Card>
          <a
            href={`tel:${CONTACT.phone.replace(/\s/g, "")}`}
            className={cn(buttonVariants({ variant: "ghost", size: "lg" }), "px-4")}
          >
            <Phone aria-hidden className="size-6 shrink-0" />
            {t("help")}
          </a>
        </div>
      </main>
    </div>
  );
}
