"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CircleCheck, Trash2, TriangleAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { PasswordField } from "@/components/auth/fields";
import { FormError } from "@/components/auth/form-error";
import { UnsentWarning } from "@/components/auth/unsent-warning";
import { useSubmission, type Failure } from "@/components/auth/use-submission";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import type { Locale } from "@/i18n/locales";
import { clearLocalData } from "@/lib/auth/local-data";
import { deleteAccountFormSchema } from "@/lib/validations/profile";
import { deleteAccountAction } from "@/services/profile/actions";

type Values = z.input<typeof deleteAccountFormSchema>;

function DeletionError({ failure }: { failure: Failure | null }) {
  const t = useTranslations("dashboard.account");
  if (failure?.code === "INVALID_CREDENTIALS") return <Alert variant="error" title={t("wrong")} />;
  if (failure?.code === "FORBIDDEN") return <Alert variant="error" title={t("forbidden")} />;
  return <FormError failure={failure} />;
}

function DeletionForm({ onCancel }: { onCancel: () => void }) {
  const t = useTranslations("dashboard");
  const locale = useLocale() as Locale;
  const { failure, leaving, submit } = useSubmission();
  const { control, handleSubmit, formState } = useForm<Values>({
    resolver: zodResolver(deleteAccountFormSchema),
    defaultValues: { password: "" },
  });
  const busy = formState.isSubmitting || leaving;

  const onSubmit = handleSubmit(async ({ password }) => {
    await submit(async () => {
      const result = await deleteAccountAction({ password, locale });
      if (result.ok) await clearLocalData();
      return result;
    });
  });

  return (
    <form method="post" noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
      <ul className="flex flex-col gap-3 text-body text-dark">
        <li className="flex items-start gap-3">
          <Trash2 aria-hidden className="size-6 shrink-0 text-error-text" />
          {t("account.erased")}
        </li>
        <li className="flex items-start gap-3">
          <CircleCheck aria-hidden className="size-6 shrink-0 text-success-text" />
          {t("account.kept")}
        </li>
        <li className="flex items-start gap-3 text-error-text">
          <TriangleAlert aria-hidden className="size-6 shrink-0" />
          {t("account.final")}
        </li>
      </ul>
      <PasswordField control={control} name="password" label={t("account.password")} autoComplete="current-password" />
      <UnsentWarning />
      <DeletionError failure={failure} />
      <Button type="submit" variant="destructive" size="lg" icon={Trash2} loading={busy} className="px-4">
        {t("account.confirm")}
      </Button>
      <Button variant="secondary" size="lg" disabled={busy} onClick={onCancel} className="px-4">
        {t("cancel")}
      </Button>
    </form>
  );
}

/** Supprimer son compte : ce qui part, ce qui reste, puis le mot de passe. */
export function DeleteAccount() {
  const t = useTranslations("dashboard");
  const [open, setOpen] = useState(false);

  return (
    <Modal
      title={t("account.confirmTitle")}
      closeLabel={t("close")}
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button variant="destructive" size="lg" icon={Trash2} className="w-full px-4">
          {t("account.button")}
        </Button>
      }
    >
      <DeletionForm onCancel={() => setOpen(false)} />
    </Modal>
  );
}
