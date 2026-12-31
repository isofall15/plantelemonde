"use client";

import { CircleCheck, CircleX, Clock, LoaderCircle, Receipt, RotateCcw, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { buttonVariants } from "@/components/ui/button";
import { donationLimits } from "@/constants/limits";
import { Link } from "@/i18n/navigation";
import { socialRequest as apiRequest } from "@/lib/social/client";
import { cn } from "@/lib/utils/cn";
import type { DonationStatus } from "@/services/payments/read";

type DonationResultProps = {
  txRef: string;
  token: string | undefined;
  initial: DonationStatus;
};

const views = {
  pending: { icon: LoaderCircle, color: "text-primary", title: "pending", text: null },
  succeeded: { icon: CircleCheck, color: "text-success", title: "succeeded", text: "succeededText" },
  failed: { icon: CircleX, color: "text-error", title: "failed", text: "failedText" },
  anomaly: { icon: TriangleAlert, color: "text-accent", title: "anomaly", text: "anomalyText" },
  refunded: { icon: RotateCcw, color: "text-primary", title: "refunded", text: null },
} as const;

/**
 * L'état d'un don, tel que la base le dit. Tant qu'il est en attente, la page repose la question
 * au serveur quelques fois, puis s'arrête et dit que le reçu arrivera par e-mail.
 */
export function DonationResult({ txRef, token, initial }: DonationResultProps) {
  const t = useTranslations("donate.result");
  const [status, setStatus] = useState(initial);
  const [tries, setTries] = useState(0);
  const waiting = status === "pending" && tries < donationLimits.pollTries;

  useEffect(() => {
    if (!waiting) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const query = new URLSearchParams({ ref: txRef, ...(token ? { t: token } : {}) });
      void apiRequest<{ status: DonationStatus }>(`/api/donations/status?${query}`, { signal: controller.signal }).then(
        (result) => {
          if (controller.signal.aborted) return;
          if (result.ok) setStatus(result.data.status);
          setTries((count) => count + 1);
        },
      );
    }, donationLimits.pollMs);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [waiting, tries, txRef, token]);

  const slow = status === "pending" && !waiting;
  const { icon: Icon, color, title, text } = views[status];
  const Shown = slow ? Clock : Icon;
  const query = { ref: txRef, ...(token ? { t: token } : {}) };

  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <Shown aria-hidden className={cn("size-20", color, waiting && "motion-safe:animate-spin")} />
      <div role="status" className="flex flex-col gap-2">
        <p className="text-h3">{slow ? t("slow") : t(title)}</p>
        {text && <p className="text-body text-gray">{t(text)}</p>}
      </div>
      {status === "succeeded" && (
        <Link href={{ pathname: "/sponsoring/recu", query }} prefetch={false} className={buttonVariants({ size: "lg" })}>
          <Receipt aria-hidden className="size-6 shrink-0" />
          {t("receipt")}
        </Link>
      )}
      {status === "failed" && (
        <Link href="/sponsoring" prefetch={false} className={buttonVariants({ variant: "accent", size: "lg" })}>
          <RotateCcw aria-hidden className="size-6 shrink-0" />
          {t("retry")}
        </Link>
      )}
      <Link href="/" prefetch={false} className={buttonVariants({ variant: "ghost" })}>
        {t("home")}
      </Link>
    </div>
  );
}
