import { Lock } from "lucide-react";
import { useTranslations } from "next-intl";

/** L'avertissement en tête des messages : ce que le chiffrement protège, et ce qu'un signalement ouvre. */
export function EncryptionNotice() {
  const t = useTranslations("messaging.encryption");

  return (
    <p
      className="flex items-start gap-3 rounded-lg border border-border bg-accent-soft p-3 text-caption text-dark"
      data-encryption-notice
    >
      <Lock aria-hidden className="size-6 shrink-0 text-primary" />
      {t("notice")}
    </p>
  );
}
