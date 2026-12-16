"use client";

import { CloudOff, House, RotateCw } from "lucide-react";
import { useTranslations } from "next-intl";

import { PageIcon } from "@/components/layout/page-icon";
import { ProvisionalPage } from "@/components/layout/provisional-page";
import { Button, buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

// Message volontairement générique : le détail de l'erreur reste dans les journaux du serveur.
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations("errors");

  return (
    <ProvisionalPage
      title={t("title")}
      lead={t("description")}
      visual={<PageIcon icon={CloudOff} />}
      scenery={false}
      action={
        <>
          <Button size="lg" icon={RotateCw} onClick={() => retry()}>
            {t("retry")}
          </Button>
          <Link href="/" className={buttonVariants({ variant: "ghost" })}>
            <House aria-hidden className="size-5 shrink-0" />
            {t("backHome")}
          </Link>
        </>
      }
    />
  );
}
