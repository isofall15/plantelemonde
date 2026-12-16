import { KeyRound } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { AuthShell } from "@/components/auth/auth-shell";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { ClientMessages } from "@/components/layout/client-messages";
import { initLocale } from "@/i18n/server";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "pages" });
  return { title: t("forgotPassword.title"), description: t("forgotPassword.description") };
}

export default async function ForgotPasswordPage({ params }: Props) {
  await initLocale(params);
  const t = await getTranslations("pages");
  const auth = await getTranslations("auth");

  return (
    <AuthShell
      icon={KeyRound}
      title={t("forgotPassword.title")}
      lead={auth("forgot.lead")}
      speech={auth("forgot.speech")}
    >
      <ClientMessages namespaces={["auth"]}>
        <ForgotPasswordForm />
      </ClientMessages>
    </AuthShell>
  );
}
