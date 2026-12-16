"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { LogIn, UserPlus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { Button, buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { signUpFormSchema } from "@/lib/validations/auth";
import { signUpAction } from "@/services/auth/actions";

import { PasswordField, TextField } from "./fields";
import { FormError } from "./form-error";
import { TurnstileWidget, useTurnstile } from "./turnstile";
import { usePageQuery } from "./use-page-query";
import { useSubmission } from "./use-submission";

type Values = z.input<typeof signUpFormSchema>;

export function SignUpForm() {
  const t = useTranslations("auth");
  const locale = useLocale() as Locale;
  const query = usePageQuery();
  const { token, round, setToken, reset } = useTurnstile();
  const { failure, leaving, submit, fail } = useSubmission();
  const { control, handleSubmit, formState } = useForm<Values>({
    resolver: zodResolver(signUpFormSchema),
    defaultValues: { lastName: "", firstName: "", email: "", password: "", confirmPassword: "" },
  });

  const next = query?.get("next") ?? undefined;
  const onSubmit = handleSubmit(async (values) => {
    if (!token) return fail({ code: "CAPTCHA_REQUIRED" });
    // Le jeton est consommé par cet envoi : après un échec, il en faut un autre.
    await submit(() => signUpAction({ ...values, locale, next, captchaToken: token }), reset);
  });

  return (
    <form method="post" noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
      <TextField control={control} name="lastName" label={t("fields.lastName")} autoComplete="family-name" autoCapitalize="words" />
      <TextField control={control} name="firstName" label={t("fields.firstName")} autoComplete="given-name" autoCapitalize="words" />
      <TextField control={control} name="email" label={t("fields.email")} type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} />
      <PasswordField control={control} name="password" label={t("fields.password")} hint={t("passwordHint")} autoComplete="new-password" meter />
      <PasswordField control={control} name="confirmPassword" label={t("fields.confirmPassword")} autoComplete="new-password" />
      <TurnstileWidget round={round} onToken={setToken} locale={locale} />
      <FormError failure={failure} />
      <Button type="submit" size="lg" icon={UserPlus} disabled={!query} loading={formState.isSubmitting || leaving} className="w-full">
        {t("signUp.submit")}
      </Button>
      <Link href={{ pathname: "/connexion", query: next ? { next } : {} }} className={buttonVariants({ variant: "secondary", size: "lg" })}>
        <LogIn aria-hidden className="size-5 shrink-0" />
        {t("signUp.haveAccount")}
      </Link>
    </form>
  );
}
