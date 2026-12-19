import { KeyRound } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { AuthShell } from "@/components/auth/auth-shell";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { ClientMessages } from "@/components/layout/client-messages";
import { initLocale } from "@/i18n/server";
import { staticMetadata } from "@/lib/seo/metadata";

type Props = { params: Promise<{ locale: string }> };

export const generateMetadata = staticMetadata("/mot-de-passe-oublie");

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
