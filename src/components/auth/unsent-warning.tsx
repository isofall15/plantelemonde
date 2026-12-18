"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { Alert } from "@/components/ui/alert";
import { unsentCount } from "@/lib/offline/events";

/** Avant de quitter ou de supprimer un compte : les arbres pas encore envoyés seront effacés. */
export function UnsentWarning() {
  const t = useTranslations("dashboard");
  const [unsent] = useState(() => unsentCount() > 0);
  return unsent ? <Alert variant="warning" title={t("unsent")} /> : null;
}
