import { MailCheck } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { AuthShell } from "@/components/auth/auth-shell";
import { VerifyForm } from "@/components/auth/verify-form";
import { ClientMessages } from "@/components/layout/client-messages";
import { initLocale } from "@/i18n/server";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "pages" });
  return {
    title: t("verification.title"),
    description: t("verification.description"),
    // L'URL de cette page porte une adresse e-mail : elle n'a rien à faire dans un moteur de recherche.
    robots: { index: false, follow: false },
  };
}

export default async function VerificationPage({ params }: Props) {
  await initLocale(params);
  const t = await getTranslations("pages");
  const auth = await getTranslations("auth");

  return (
    <AuthShell
      icon={MailCheck}
      title={t("verification.title")}
      lead={auth("verify.lead")}
      speech={auth("verify.speech")}
    >
      <ClientMessages namespaces={["auth"]}>
        <VerifyForm />
      </ClientMessages>
    </AuthShell>
  );
}
