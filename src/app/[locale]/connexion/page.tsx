import { LogIn } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { AuthShell } from "@/components/auth/auth-shell";
import { LogInForm } from "@/components/auth/log-in-form";
import { ClientMessages } from "@/components/layout/client-messages";
import { initLocale } from "@/i18n/server";
import { staticMetadata } from "@/lib/seo/metadata";

type Props = { params: Promise<{ locale: string }> };

export const generateMetadata = staticMetadata("/connexion");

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
