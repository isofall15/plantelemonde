import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { ClientMessages } from "@/components/layout/client-messages";
import { Alert } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { locales, type Locale } from "@/i18n/locales";
import { listLanguages } from "@/lib/utils/format";
import type { CountryList } from "@/services/plantations/reference-lists";
import type { OwnProfile } from "@/services/profile/profile";

import { AvatarEditor } from "./avatar-editor";
import { ChangePasswordForm } from "./change-password-form";
import { DashboardShell } from "./dashboard-shell";
import { DeleteAccount } from "./delete-account";
import { LogOutEverywhere } from "./log-out-everywhere";
import { ProfileForm } from "./profile-form";

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-h3">
        {title}
      </h2>
      <Card className="flex flex-col gap-6 p-4 md:p-6">{children}</Card>
    </section>
  );
}

type SettingsScreenProps = {
  profile: OwnProfile;
  countries: CountryList["countries"];
  locale: Locale;
  /** Le profil vient d'être enregistré. */
  saved: boolean;
};

/** Les réglages : le profil, la sécurité, le compte. */
export function SettingsScreen({ profile, countries, locale, saved }: SettingsScreenProps) {
  const t = useTranslations("dashboard");

  return (
    <DashboardShell current="settings" title={t("settings.title")}>
      {saved && <Alert variant="success" title={t("settings.saved")} />}

      <ClientMessages namespaces={["dashboard", "auth"]}>
        <Section id="profil" title={t("profile.title")}>
          <AvatarEditor
            initialUrl={profile.avatarUrl}
            name={[profile.firstName, profile.lastName].filter(Boolean).join(" ")}
          />
          <ProfileForm
            countries={countries.map(({ code, name }) => ({ code, name }))}
            languages={listLanguages(locales)}
            initial={{
              firstName: profile.firstName ?? "",
              lastName: profile.lastName ?? "",
              countryCode: profile.countryCode ?? "",
              city: profile.city ?? "",
              bio: profile.bio ?? "",
              // Une langue enregistrée que le site ne propose plus laisse celle de la page.
              locale: locales.find((each) => each === profile.locale) ?? locales.find((each) => each === locale) ?? locales[0],
            }}
          />
        </Section>

        <Section id="securite" title={t("security.title")}>
          <ChangePasswordForm />
          <hr className="border-border" />
          <LogOutEverywhere />
        </Section>

        <Section id="compte" title={t("account.title")}>
          <p className="text-body text-gray">{t("account.description")}</p>
          <DeleteAccount />
        </Section>
      </ClientMessages>
    </DashboardShell>
  );
}
