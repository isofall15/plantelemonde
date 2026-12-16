"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { BadgeCheck, LogIn, RotateCw } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils/cn";
import { codeFormSchema, resendCodeRequestSchema } from "@/lib/validations/auth";
import { resendCodeAction, verifyCodeAction } from "@/services/auth/actions";

import { CodeField } from "./fields";
import { FormError } from "./form-error";
import { usePageQuery } from "./use-page-query";
import { useSubmission } from "./use-submission";

export const RESEND_DELAY_SECONDS = 60;

type Values = z.input<typeof codeFormSchema>;

function useCountdown(from: number) {
  const [seconds, setSeconds] = useState(from);
  const running = seconds > 0;
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setSeconds((value) => Math.max(0, value - 1)), 1000);
    return () => clearInterval(timer);
  }, [running]);
  return { seconds, restart: () => setSeconds(from) };
}

export function VerifyForm() {
  const t = useTranslations("auth");
  const locale = useLocale() as Locale;
  const query = usePageQuery();
  const verification = useSubmission();
  const resending = useSubmission();
  const [resent, setResent] = useState(false);
  const countdown = useCountdown(RESEND_DELAY_SECONDS);
  const { control, handleSubmit, formState } = useForm<Values>({
    resolver: zodResolver(codeFormSchema),
    defaultValues: { code: "" },
  });

  const address = resendCodeRequestSchema.safeParse({ email: query?.get("email") ?? "" });
  if (query && !address.success) {
    return (
      <div className="flex flex-col gap-4">
        <Alert variant="info" title={t("verify.missingEmail")} />
        <Link href="/connexion" className={buttonVariants({ size: "lg" })}>
          <LogIn aria-hidden className="size-5 shrink-0" />
          {t("verify.logIn")}
        </Link>
      </div>
    );
  }

  const email = address.success ? address.data.email : "";
  const onSubmit = handleSubmit(async ({ code }) => {
    setResent(false);
    resending.fail(null);
    await verification.submit(() => verifyCodeAction({ code, email, locale, next: query?.get("next") ?? undefined }));
  });

  async function resend() {
    setResent(false);
    verification.fail(null);
    const sent = await resending.submit(() => resendCodeAction({ email }));
    if (sent) {
      setResent(true);
      countdown.restart();
    }
  }

  return (
    // Invisible tant que l'URL n'est pas lue : sans adresse, un message prendra sa place.
    <form method="post" noValidate onSubmit={onSubmit} className={cn("flex flex-col gap-4", !query && "invisible")}>
      {email && <p className="text-center text-body break-words text-dark">{t("verify.sentTo", { email })}</p>}
      <CodeField control={control} name="code" label={t("fields.code")} />
      <FormError failure={verification.failure ?? resending.failure} />
      {resent && <Alert variant="success" title={t("verify.resent")} />}
      <Button type="submit" size="lg" icon={BadgeCheck} disabled={!query} loading={formState.isSubmitting || verification.leaving} className="w-full">
        {t("verify.submit")}
      </Button>
      <Button variant="secondary" size="lg" icon={RotateCw} disabled={!query || countdown.seconds > 0} onClick={resend} className="w-full">
        {countdown.seconds > 0 ? t("verify.resendIn", { seconds: countdown.seconds }) : t("verify.resend")}
      </Button>
      <p className="text-center text-caption text-gray">{t("verify.notReceived")}</p>
      <Link href="/connexion" className={buttonVariants({ variant: "ghost", size: "lg" })}>
        <LogIn aria-hidden className="size-5 shrink-0" />
        {t("verify.logIn")}
      </Link>
    </form>
  );
}
