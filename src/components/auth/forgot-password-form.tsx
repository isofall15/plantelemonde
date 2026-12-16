"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Mail } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils/cn";
import { forgotPasswordFormSchema } from "@/lib/validations/auth";
import { requestPasswordResetAction } from "@/services/auth/actions";

import { TextField } from "./fields";
import { FormError } from "./form-error";
import { TurnstileWidget, useTurnstile } from "./turnstile";
import { usePageQuery } from "./use-page-query";
import { useSubmission } from "./use-submission";

type Values = z.input<typeof forgotPasswordFormSchema>;

export function ForgotPasswordForm() {
  const t = useTranslations("auth");
  const locale = useLocale() as Locale;
  const query = usePageQuery();
  const { token, round, setToken, reset } = useTurnstile();
  const { failure, leaving, submit, fail } = useSubmission();
  const { control, handleSubmit, formState, getValues, setValue } = useForm<Values>({
    resolver: zodResolver(forgotPasswordFormSchema),
    defaultValues: { email: "" },
  });

  // Adresse déjà connue de la page précédente : inutile de la faire retaper.
  const known = query?.get("email");
  useEffect(() => {
    if (known && !getValues("email")) setValue("email", known);
  }, [known, getValues, setValue]);

  const onSubmit = handleSubmit(async (values) => {
    if (!token) return fail({ code: "CAPTCHA_REQUIRED" });
    await submit(() => requestPasswordResetAction({ ...values, locale, captchaToken: token }), reset);
  });

  return (
    <form method="post" noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
      {query?.get("etat") === "adresse-confirmee" && !failure && (
        <Alert variant="success" title={t("forgot.addressConfirmed")} />
      )}
      <TextField control={control} name="email" label={t("fields.email")} type="email" inputMode="email" autoComplete="username" autoCapitalize="none" spellCheck={false} />
      <TurnstileWidget round={round} onToken={setToken} locale={locale} />
      <FormError failure={failure} />
      <Button type="submit" size="lg" icon={Mail} disabled={!query} loading={formState.isSubmitting || leaving} className="w-full">
        {t("forgot.submit")}
      </Button>
      <Link href="/connexion" className={cn(buttonVariants({ variant: "ghost", size: "lg" }), "px-4")}>
        <ArrowLeft aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
        {t("forgot.back")}
      </Link>
    </form>
  );
}
