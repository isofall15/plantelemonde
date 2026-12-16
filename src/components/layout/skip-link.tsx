import { useTranslations } from "next-intl";

import { buttonVariants } from "@/components/ui/button";
import { MAIN_CONTENT_ID } from "@/constants/navigation";
import { cn } from "@/lib/utils/cn";

/** Premier élément atteint au clavier : hors de l'écran, il apparaît en recevant le focus. */
export function SkipLink() {
  const t = useTranslations("a11y");

  return (
    <a
      href={`#${MAIN_CONTENT_ID}`}
      data-site-chrome
      className={cn(buttonVariants(), "fixed start-4 top-4 z-50 -translate-y-24 focus:translate-y-0")}
    >
      {t("skipToContent")}
    </a>
  );
}
