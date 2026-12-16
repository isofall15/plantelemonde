import { House, TreePine } from "lucide-react";
import { useTranslations } from "next-intl";

import { PageIcon } from "@/components/layout/page-icon";
import { ProvisionalPage } from "@/components/layout/provisional-page";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";

export default function NotFound() {
  const t = useTranslations("errors");

  return (
    <ProvisionalPage
      title={t("notFoundTitle")}
      lead={t("notFoundDescription")}
      visual={<PageIcon icon={TreePine} />}
      action={
        <Link href="/" className={buttonVariants({ size: "lg" })}>
          <House aria-hidden className="size-6 shrink-0" />
          {t("backHome")}
        </Link>
      }
    />
  );
}
