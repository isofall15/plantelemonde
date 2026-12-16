import { LogIn } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { AuthShell } from "@/components/auth/auth-shell";
import { LogInForm } from "@/components/auth/log-in-form";
import { ClientMessages } from "@/components/layout/client-messages";
import { initLocale } from "@/i18n/server";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const locale = await initLocale(params);
  const t = await getTranslations({ locale, namespace: "pages" });
  return { title: t("login.title"), description: t("login.description") };
}

export default async function LogInPage({ params }: Props) {
  await initLocale(params);
  const t = await getTranslations("pages");
  const auth = await getTranslations("auth");

  return (
    <AuthShell
      icon={LogIn}
      title={t("login.title")}
      lead={auth("logIn.lead")}
      speech={auth("logIn.speech")}
    >
      <ClientMessages namespaces={["auth"]}>
        <LogInForm />
      </ClientMessages>
    </AuthShell>
  );
}
