import { LockKeyhole } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { AuthShell } from "@/components/auth/auth-shell";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { ClientMessages } from "@/components/layout/client-messages";
import { initLocale } from "@/i18n/server";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "pages" });
  return {
    title: t("resetPassword.title"),
    description: t("resetPassword.description"),
    // L'URL de cette page porte une adresse e-mail : elle n'a rien à faire dans un moteur de recherche.
    robots: { index: false, follow: false },
  };
}

export default async function ResetPasswordPage({ params }: Props) {
  await initLocale(params);
  const t = await getTranslations("pages");
  const auth = await getTranslations("auth");

  return (
    <AuthShell
      icon={LockKeyhole}
      title={t("resetPassword.title")}
      lead={auth("reset.lead")}
      speech={auth("reset.speech")}
    >
      <ClientMessages namespaces={["auth"]}>
        <ResetPasswordForm />
      </ClientMessages>
    </AuthShell>
  );
}
