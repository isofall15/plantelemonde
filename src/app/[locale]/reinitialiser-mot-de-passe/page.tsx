import { LockKeyhole } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { AuthShell } from "@/components/auth/auth-shell";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { ClientMessages } from "@/components/layout/client-messages";
import { initLocale } from "@/i18n/server";
import { staticMetadata } from "@/lib/seo/metadata";

type Props = { params: Promise<{ locale: string }> };

export const generateMetadata = staticMetadata("/reinitialiser-mot-de-passe");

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
