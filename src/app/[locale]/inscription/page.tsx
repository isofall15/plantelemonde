import { UserPlus } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { AuthShell } from "@/components/auth/auth-shell";
import { SignUpForm } from "@/components/auth/sign-up-form";
import { ClientMessages } from "@/components/layout/client-messages";
import { initLocale } from "@/i18n/server";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "pages" });
  return { title: t("signup.title"), description: t("signup.description") };
}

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
