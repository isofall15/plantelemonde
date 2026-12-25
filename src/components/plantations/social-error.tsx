"use client";

import { useTranslations } from "next-intl";

import { Alert } from "@/components/ui/alert";
import type { SocialFailure } from "@/lib/social/client";

/** Pourquoi un envoi n'a pas abouti, avec des mots simples. */
export function SocialError({ failure }: { failure: Pick<SocialFailure, "code" | "retryAfterSeconds"> | null }) {
  const t = useTranslations("social.errors");
  if (!failure) return null;

  const message = () => {
    switch (failure.code) {
      case "network":
        return t("network");
      case "banned":
        return t("banned");
      case "FEATURE_CLOSED":
        return t("closed");
      case "CONFLICT":
        return t("duplicate");
      case "RATE_LIMITED":
        return t("rateLimited", { minutes: Math.max(1, Math.ceil((failure.retryAfterSeconds ?? 60) / 60)) });
      case "ACCOUNT_SUSPENDED":
      case "FORBIDDEN":
        return t("suspended");
      case "UNAUTHENTICATED":
        return t("session");
      case "NOT_FOUND":
        return t("notFound");
      default:
        return t("generic");
    }
  };

  return <Alert variant="error" title={message()} />;
}
