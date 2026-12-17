"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { KeyRound, LogIn, UserPlus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils/cn";
import { logInFormSchema } from "@/lib/validations/auth";
import { logInAction } from "@/services/auth/actions";

import { PasswordField, TextField } from "./fields";
import { FormError } from "./form-error";
import { TurnstileWidget, useTurnstile } from "./turnstile";
import { usePageQuery } from "./use-page-query";
import { useSubmission } from "./use-submission";

type Values = z.input<typeof logInFormSchema>;

// Ce que la page de connexion confirme quand on y arrive après une action sur son compte.
const notices = {
  "mot-de-passe-change": "logIn.passwordChanged",
  "deconnecte-partout": "logIn.loggedOutEverywhere",
  "compte-supprime": "logIn.accountDeleted",
} as const;

function noticeFor(state: string | null | undefined) {
  return state && Object.hasOwn(notices, state) ? notices[state as keyof typeof notices] : null;
}

export function LogInForm() {
  const t = useTranslations("auth");
  const locale = useLocale() as Locale;
  const query = usePageQuery();
  const { token, round, setToken, reset } = useTurnstile();
  const { failure, leaving, submit, fail } = useSubmission();
  // Turnstile n'apparaît que lorsque le serveur le demande, après plusieurs essais.
  const [captcha, setCaptcha] = useState(false);
  const { control, handleSubmit, formState } = useForm<Values>({
    resolver: zodResolver(logInFormSchema),
    defaultValues: { email: "", password: "" },
  });

  const notice = noticeFor(query?.get("etat"));
  const next = query?.get("next") ?? undefined;
  const onSubmit = handleSubmit(async (values) => {
    if (captcha && !token) return fail({ code: "CAPTCHA_REQUIRED" });
    await submit(
      () => logInAction({ ...values, locale, next, captchaToken: token ?? undefined }),
      ({ code }) => {
        if (code === "CAPTCHA_REQUIRED") setCaptcha(true);
        reset();
      },
    );
  });

  return (
    <form method="post" noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
      {notice && !failure && <Alert variant="success" title={t(notice)} />}
      <TextField control={control} name="email" label={t("fields.email")} type="email" inputMode="email" autoComplete="username" autoCapitalize="none" spellCheck={false} />
      <PasswordField control={control} name="password" label={t("fields.password")} autoComplete="current-password" />
      {captcha && <TurnstileWidget round={round} onToken={setToken} locale={locale} />}
      <FormError failure={failure} />
      <Button type="submit" size="lg" icon={LogIn} disabled={!query} loading={formState.isSubmitting || leaving} className="w-full">
        {t("logIn.submit")}
      </Button>
      <Link href="/mot-de-passe-oublie" className={cn(buttonVariants({ variant: "ghost", size: "lg" }), "px-4")}>
        <KeyRound aria-hidden className="size-5 shrink-0" />
        {t("logIn.forgot")}
      </Link>
      <Link href={{ pathname: "/inscription", query: next ? { next } : {} }} className={buttonVariants({ variant: "secondary", size: "lg" })}>
        <UserPlus aria-hidden className="size-5 shrink-0" />
        {t("logIn.createAccount")}
      </Link>
    </form>
  );
}
