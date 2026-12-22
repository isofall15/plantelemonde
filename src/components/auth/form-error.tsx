"use client";

import { useTranslations } from "next-intl";

import { ReloadAlert } from "@/components/layout/reload-alert";
import { Alert } from "@/components/ui/alert";

import type { Failure } from "./use-submission";

/** Message d'un envoi qui n'a pas abouti, avec son icône. */
export function FormError({ failure }: { failure: Failure | null }) {
  const t = useTranslations("auth");
  if (!failure) return null;
  if (failure.code === "outdated") return <ReloadAlert title={t("errors.outdated")} action={t("errors.reload")} />;

  const { code, retryAfterSeconds = 60 } = failure;
  const message = () => {
    switch (code) {
      case "network":
        return t("errors.network");
      case "INVALID_CREDENTIALS":
        return t("errors.INVALID_CREDENTIALS");
      case "INVALID_CODE":
        return t("errors.INVALID_CODE");
      case "CAPTCHA_REQUIRED":
        return t("errors.CAPTCHA_REQUIRED");
      case "ACCOUNT_SUSPENDED":
        return t("errors.ACCOUNT_SUSPENDED");
      case "RATE_LIMITED":
        return t("errors.RATE_LIMITED", { minutes: Math.max(1, Math.ceil(retryAfterSeconds / 60)) });
      case "SERVICE_UNAVAILABLE":
        return t("errors.SERVICE_UNAVAILABLE");
      default:
        return t("errors.generic");
    }
  };

  return <Alert variant="error" title={message()} />;
}
