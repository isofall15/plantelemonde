import { CircleCheck, Feather, Mail, MapPin, Newspaper, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { ContactDetails } from "@/components/contact/contact-details";
import { Blocks } from "@/components/content/blocks";
import { PartnersStrip } from "@/components/home/partners-strip";
import { PageSection } from "@/components/layout/page-section";
import { SiteLogo } from "@/components/layout/site-logo";
import { Avatar } from "@/components/ui/avatar";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { MAIN_CONTENT_ID } from "@/constants/navigation";
import { PEOPLE } from "@/constants/site";
import { Link } from "@/i18n/navigation";
import type { Block } from "@/lib/content/blocks";
import type { Partner } from "@/lib/partners/types";
import type { TeamEntry } from "@/services/content/read";

const goals = ["record", "map", "count", "honour", "community", "mobilise"] as const;

const commitments = [
  { key: "verified", icon: ShieldCheck },
  { key: "position", icon: MapPin },
  { key: "light", icon: Feather },
] as const;

function Statement({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <Card>
      <section aria-labelledby={id} className="flex flex-col gap-3">
        <span aria-hidden className="h-1 w-16 rounded-full bg-accent" />
        <h2 id={id} className="text-h2">
          {title}
        </h2>
        {children}
      </section>
    </Card>
  );
}

/** Ce qui reste à raconter est dit tel quel : rien n'est inventé. */
function Pending({ text }: { text: string }) {
  return (
    <Card className="w-full max-w-2xl text-center">
      <p className="text-body text-gray">{text}</p>
    </Card>
  );
}

type AboutScreenProps = {
  partners: readonly Partner[] | null;
  /** Rédigés par l'administration ; vides, la page dit qu'ils arrivent. */
  history?: readonly Block[];
  team?: readonly TeamEntry[];
};

export function AboutScreen({ partners, history = [], team = [] }: AboutScreenProps) {
  const t = useTranslations("about");

  return (
    <div className="page-ambiance flex flex-1 flex-col">
      <main id={MAIN_CONTENT_ID} tabIndex={-1} className="container-page flex flex-1 flex-col items-center outline-none motion-safe:animate-rise">
        <div className="flex max-w-2xl flex-col items-center gap-4 py-12 text-center md:py-16">
          <SiteLogo />
          <h1 className="text-h1">{t("title")}</h1>
          <p className="text-h3 text-primary text-balance">{t("lead")}</p>
        </div>

        <div className="grid w-full gap-6 md:grid-cols-2">
          <Statement id="mission" title={t("missionTitle")}>
            <p className="text-body">{t("missionText")}</p>
          </Statement>
          <Statement id="vision" title={t("visionTitle")}>
            <p className="text-body">{t("visionText")}</p>
            <p className="text-body text-gray">{t("ambition")}</p>
          </Statement>
        </div>

        <PageSection id="objectifs" title={t("goalsTitle")}>
          <Card className="w-full max-w-3xl">
            <ul className="grid gap-4 md:grid-cols-2">
              {goals.map((goal) => (
                <li key={goal} className="flex items-start gap-3 text-body">
                  <CircleCheck aria-hidden className="mt-0.5 size-6 shrink-0 text-primary" />
                  {t(`goals.${goal}`)}
                </li>
              ))}
            </ul>
          </Card>
        </PageSection>

        <PageSection id="engagements" title={t("commitmentsTitle")}>
          <ul className="grid w-full gap-6 md:grid-cols-3">
            {commitments.map(({ key, icon: Icon }) => (
              <li key={key}>
                <Card className="flex h-full flex-col items-center gap-4 text-center">
                  <span aria-hidden className="flex size-16 items-center justify-center rounded-full bg-primary-soft text-primary">
                    <Icon className="size-8" />
                  </span>
                  <p className="text-body">{t(`commitments.${key}`)}</p>
                </Card>
              </li>
            ))}
          </ul>
        </PageSection>

        <PageSection id="histoire" title={t("historyTitle")}>
          {history.length > 0 ? (
            <Card className="w-full max-w-2xl">
              <Blocks blocks={history} />
            </Card>
          ) : (
            <Pending text={t("historyPending")} />
          )}
        </PageSection>

        <PageSection id="personnes" title={t("peopleTitle")}>
          <ul className="grid w-full max-w-3xl gap-6 sm:grid-cols-2">
            {PEOPLE.map(({ key, name }) => (
              <li key={key}>
                <Card className="flex h-full flex-col items-center gap-3 text-center">
                  <span aria-hidden>
                    <Avatar name={name} size={96} />
                  </span>
                  <h3 className="text-h3">{name}</h3>
                  <p className="text-button text-primary">{t(`${key}Role`)}</p>
                  {key === "referent" && <p className="text-caption text-gray">{t("referentDetail")}</p>}
                </Card>
              </li>
            ))}
          </ul>
        </PageSection>

        <PageSection id="equipe" title={t("teamTitle")}>
          {team.length > 0 ? (
            <ul className="grid w-full max-w-3xl gap-6 sm:grid-cols-2">
              {team.map((member) => (
                <li key={member.id}>
                  <Card className="flex h-full flex-col items-center gap-3 text-center">
                    <span aria-hidden>
                      <Avatar name={member.name} size={96} />
                    </span>
                    <h3 className="text-h3 break-words">{member.name}</h3>
                    <p className="text-button text-primary">{member.role}</p>
                    {member.bio && <p className="text-caption text-gray">{member.bio}</p>}
                  </Card>
                </li>
              ))}
            </ul>
          ) : (
            <Pending text={t("teamPending")} />
          )}
        </PageSection>

        <Link href="/actualites" prefetch={false} className={buttonVariants({ variant: "secondary" })}>
          <Newspaper aria-hidden className="size-5 shrink-0" />
          {t("newsLink")}
        </Link>

        <PartnersStrip partners={partners} />

        <PageSection id="coordonnees" title={t("contactTitle")}>
          <Card className="flex w-full max-w-xl flex-col items-start gap-6">
            <ContactDetails />
            <Link href="/contact" prefetch={false} className={buttonVariants()}>
              <Mail aria-hidden className="size-5 shrink-0" />
              {t("write")}
            </Link>
          </Card>
        </PageSection>
      </main>
      <div aria-hidden className="scenery" />
    </div>
  );
}
