import { Clock, Mail, MapPin, Phone, Share2, type LucideIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Blocks } from "@/components/content/blocks";
import { SOCIAL_LINKS, CONTACT, type SocialLink } from "@/constants/site";
import type { Block } from "@/lib/content/blocks";
import { contactAddress, emailHref, phoneHref } from "@/lib/utils/contact";

const link = "inline-flex min-h-12 min-w-12 items-center [overflow-wrap:anywhere]";
// Sur un écran étroit, l'adresse passe à la ligne après le « @ » plutôt qu'au milieu d'un mot.
const [mailbox, domain] = CONTACT.email.split("@");
const mailboxPart = `${mailbox}@`;

function Detail({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    // Une liste de description n'admet que des `dt` et des `dd` dans chaque groupe : le pictogramme
    // est posé dans la marge, à l'intérieur du `dt`.
    <div className="relative min-h-12 ps-16">
      <dt className="text-button">
        <span aria-hidden className="absolute start-0 top-0 flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary">
          <Icon className="size-6" />
        </span>
        {label}
      </dt>
      <dd className="text-body text-gray">{children}</dd>
    </div>
  );
}

/**
 * Les coordonnées de la plateforme, lues dans site.ts. `hours` ajoute les horaires ; un réseau sans
 * adresse réelle ne s'affiche pas. `socialLinks` n'est passé que par les tests.
 */
type ContactDetailsProps = {
  hours?: boolean;
  /** Les horaires rédigés par l'administration ; vides, la page dit qu'ils arrivent. */
  hoursText?: readonly Block[];
  socialLinks?: readonly SocialLink[];
};

export function ContactDetails({ hours = false, hoursText = [], socialLinks = SOCIAL_LINKS }: ContactDetailsProps) {
  const t = useTranslations("contact");
  const locale = useLocale();

  return (
    <dl className="flex flex-col gap-5">
      <Detail icon={MapPin} label={t("address")}>
        {contactAddress(locale)}
      </Detail>
      <Detail icon={Phone} label={t("phone")}>
        <a href={phoneHref} className={link}>
          {/* Un numéro se lit de gauche à droite, y compris dans une page en arabe. */}
          <bdi dir="ltr">{CONTACT.phone}</bdi>
        </a>
      </Detail>
      <Detail icon={Mail} label={t("email")}>
        <a href={emailHref} className={link}>
          {/* Dans un seul élément : le lien est un conteneur flex, qui alignerait les morceaux côte à côte. */}
          <span>
            {mailboxPart}
            <wbr />
            {domain}
          </span>
        </a>
      </Detail>
      {hours && (
        <Detail icon={Clock} label={t("hoursTitle")}>
          {hoursText.length > 0 ? <Blocks blocks={hoursText} className="gap-1" /> : t("hoursPending")}
        </Detail>
      )}
      {socialLinks.length > 0 && (
        <Detail icon={Share2} label={t("socialTitle")}>
          <ul className="flex flex-wrap gap-x-4">
            {socialLinks.map(({ name, url }) => (
              <li key={url}>
                <a href={url} rel="noopener noreferrer" target="_blank" className={link}>
                  {name}
                </a>
              </li>
            ))}
          </ul>
        </Detail>
      )}
    </dl>
  );
}
