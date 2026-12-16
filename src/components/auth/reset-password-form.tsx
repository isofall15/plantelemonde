"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { LockKeyhole, Mail, RotateCw } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import type { Locale } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils/cn";
import { resendCodeRequestSchema, resetPasswordFormSchema } from "@/lib/validations/auth";
import { resetPasswordAction } from "@/services/auth/actions";

import { CodeField, PasswordField } from "./fields";
import { FormError } from "./form-error";
import { usePageQuery } from "./use-page-query";
import { useSubmission } from "./use-submission";

type Values = z.input<typeof resetPasswordFormSchema>;

export function ResetPasswordForm() {
  const t = useTranslations("auth");
  const locale = useLocale() as Locale;
  const query = usePageQuery();
  const { failure, leaving, submit } = useSubmission();
  const { control, handleSubmit, formState } = useForm<Values>({
    resolver: zodResolver(resetPasswordFormSchema),
    defaultValues: { code: "", password: "", confirmPassword: "" },
  });

  const address = resendCodeRequestSchema.safeParse({ email: query?.get("email") ?? "" });
  if (query && !address.success) {
    return (
      <div className="flex flex-col gap-4">
        <Alert variant="info" title={t("reset.missingEmail")} />
        <Link href="/mot-de-passe-oublie" className={buttonVariants({ size: "lg" })}>
          <Mail aria-hidden className="size-5 shrink-0" />
          {t("reset.askCode")}
        </Link>
      </div>
    );
  }

  const email = address.success ? address.data.email : "";
  const onSubmit = handleSubmit(async (values) => {
    await submit(() => resetPasswordAction({ ...values, email, locale }));
  });

  return (
    // Invisible tant que l'URL n'est pas lue : sans adresse, un message prendra sa place.
    <form method="post" noValidate onSubmit={onSubmit} className={cn("flex flex-col gap-4", !query && "invisible")}>
      {email && <p className="text-center text-body break-words text-dark">{t("reset.sentTo", { email })}</p>}
      <CodeField control={control} name="code" label={t("fields.code")} />
      <PasswordField control={control} name="password" label={t("fields.newPassword")} hint={t("passwordHint")} autoComplete="new-password" meter />
      <PasswordField control={control} name="confirmPassword" label={t("fields.confirmPassword")} autoComplete="new-password" />
      <FormError failure={failure} />
      <Button type="submit" size="lg" icon={LockKeyhole} disabled={!query} loading={formState.isSubmitting || leaving} className="w-full">
        {t("reset.submit")}
      </Button>
      <Link href={{ pathname: "/mot-de-passe-oublie", query: email ? { email } : {} }} className={cn(buttonVariants({ variant: "ghost", size: "lg" }), "px-4")}>
        <RotateCw aria-hidden className="size-5 shrink-0" />
        {t("reset.newCode")}
      </Link>
    </form>
  );
}
