"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { KeyRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { PasswordField } from "@/components/auth/fields";
import { FormError } from "@/components/auth/form-error";
import { useSubmission } from "@/components/auth/use-submission";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { changePasswordFormSchema } from "@/lib/validations/auth";
import { changePasswordAction } from "@/services/auth/actions";

type Values = z.input<typeof changePasswordFormSchema>;

const empty: Values = { currentPassword: "", password: "", confirmPassword: "" };

export function ChangePasswordForm() {
  const t = useTranslations("dashboard.password");
  const { failure, submit } = useSubmission();
  const [changed, setChanged] = useState(false);
  const { control, handleSubmit, formState, reset } = useForm<Values>({
    resolver: zodResolver(changePasswordFormSchema),
    defaultValues: empty,
  });

  const onSubmit = handleSubmit(async (values) => {
    setChanged(false);
    if (await submit(() => changePasswordAction(values))) {
      reset(empty);
      setChanged(true);
    }
  });

  return (
    <form method="post" noValidate onSubmit={onSubmit} aria-labelledby="mot-de-passe" className="flex flex-col gap-4">
      <h3 id="mot-de-passe" className="text-button">
        {t("title")}
      </h3>
      <PasswordField control={control} name="currentPassword" label={t("current")} autoComplete="current-password" />
      <PasswordField control={control} name="password" label={t("new")} autoComplete="new-password" meter />
      <PasswordField control={control} name="confirmPassword" label={t("confirm")} autoComplete="new-password" />
      {changed && <Alert variant="success" title={t("changed")} />}
      {failure?.code === "INVALID_CREDENTIALS" ? <Alert variant="error" title={t("wrong")} /> : <FormError failure={failure} />}
      <Button type="submit" variant="secondary" size="lg" icon={KeyRound} loading={formState.isSubmitting} className="w-full">
        {t("submit")}
      </Button>
    </form>
  );
}
