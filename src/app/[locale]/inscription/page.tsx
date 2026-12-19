import { UserPlus } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { AuthShell } from "@/components/auth/auth-shell";
import { SignUpForm } from "@/components/auth/sign-up-form";
import { ClientMessages } from "@/components/layout/client-messages";
import { initLocale } from "@/i18n/server";
import { staticMetadata } from "@/lib/seo/metadata";

type Props = { params: Promise<{ locale: string }> };

export const generateMetadata = staticMetadata("/inscription");

export default async function SignUpPage({ params }: Props) {
  await initLocale(params);
  const t = await getTranslations("pages");
  const auth = await getTranslations("auth");

  return (
    <AuthShell
      icon={UserPlus}
      title={t("signup.title")}
      lead={auth("signUp.lead")}
      speech={auth("signUp.speech")}
    >
      <ClientMessages namespaces={["auth"]}>
        <SignUpForm />
      </ClientMessages>
    </AuthShell>
  );
}
