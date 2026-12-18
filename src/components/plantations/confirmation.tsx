"use client";

import { CircleCheck, Clock, Sprout, TreeDeciduous, WifiOff } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { Ref } from "react";

import { InstallPrompt } from "@/components/layout/install-prompt";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SpeakButton } from "@/components/ui/speak-button";
import type { Locale } from "@/i18n/locales";
import { localizedPath } from "@/lib/auth/private-paths";
import type { SubmitFailure, SubmitResult } from "@/lib/offline/submitter";
import { cn } from "@/lib/utils/cn";

type ConfirmationProps = {
  outcome: Exclude<SubmitResult, SubmitFailure>;
  onAgain: () => void;
  headingRef: Ref<HTMLHeadingElement>;
};

export function Confirmation({ outcome, onAgain, headingRef }: ConfirmationProps) {
  const t = useTranslations("plant");
  const locale = useLocale() as Locale;
  const sent = outcome.status === "sent";
  const Badge = sent ? CircleCheck : WifiOff;

  return (
    <div className="flex flex-col gap-6">
      <Card className="flex flex-col items-center gap-6 p-4 text-center md:p-6">
        <span aria-hidden className="relative flex size-32 items-center justify-center rounded-full bg-primary-soft">
          <Sprout className="size-20 text-primary" />
          <span className="absolute end-0 bottom-0 flex size-12 items-center justify-center rounded-full bg-surface text-success shadow-card">
            <Badge className="size-10" />
          </span>
        </span>
        <h2 ref={headingRef} tabIndex={-1} className="text-h2 outline-none">
          {sent ? t("done.title") : t("done.queuedTitle")}
        </h2>
        {sent ? (
          <>
            <div className="flex w-full items-start gap-3 rounded-lg border border-border bg-accent-soft p-4 text-start">
              <Clock aria-hidden className="size-8 shrink-0 text-dark" />
              <div className="flex min-w-0 flex-col gap-1">
                <p className="text-button text-dark">{t("done.pending")}</p>
                <p className="text-body text-dark">{t("done.counted")}</p>
              </div>
            </div>
            <dl className="flex w-full flex-col gap-1">
              <dt className="text-caption text-gray">{t("done.reference")}</dt>
              <dd dir="ltr" data-testid="plantation-id" className="text-body break-all text-dark">
                {outcome.id}
              </dd>
            </dl>
          </>
        ) : (
          <p className="text-body text-dark">{t("done.queued")}</p>
        )}
        <SpeakButton
          text={sent ? t("done.speech") : t("done.queuedSpeech")}
          label={t("listen")}
          stopLabel={t("stopListening")}
          className="size-14"
        />
      </Card>
      <div className="flex flex-col gap-3">
        <Button size="lg" icon={Sprout} onClick={onAgain} className="min-h-16 px-4">
          {t("done.again")}
        </Button>
        {/* Lien ordinaire : l'espace personnel est rendu à chaque requête, rien à précharger. */}
        <a
          href={localizedPath("/dashboard", locale)}
          className={cn(buttonVariants({ variant: "secondary", size: "lg" }), "min-h-16 px-4")}
        >
          <TreeDeciduous aria-hidden className="size-5 shrink-0" />
          {t("done.list")}
        </a>
      </div>
      <InstallPrompt />
    </div>
  );
}
