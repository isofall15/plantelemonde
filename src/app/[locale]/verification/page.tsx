import { MailCheck } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { AuthShell } from "@/components/auth/auth-shell";
import { VerifyForm } from "@/components/auth/verify-form";
import { ClientMessages } from "@/components/layout/client-messages";
import { initLocale } from "@/i18n/server";
import { staticMetadata } from "@/lib/seo/metadata";

type Props = { params: Promise<{ locale: string }> };

export const generateMetadata = staticMetadata("/verification");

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
