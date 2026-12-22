"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Send } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { TurnstileWidget, useTurnstile } from "@/components/auth/turnstile";
import { useSubmission, type Failure } from "@/components/auth/use-submission";
import { ReloadAlert } from "@/components/layout/reload-alert";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { contactLimits } from "@/constants/contact";
import { contactFormSchema, type ContactValidationKey } from "@/lib/validations/contact";
import { sendContactAction } from "@/services/contact/actions";

type Values = z.input<typeof contactFormSchema>;

const empty: Values = { fullName: "", email: "", subject: "", message: "" };

/**
 * Le formulaire de contact. En cas d'échec, tout ce qui a été saisi reste à l'écran. Sans clé
 * anti-robot, rien ne pourrait partir : le formulaire le dit et renvoie au téléphone.
 */
export function ContactForm() {
  const t = useTranslations("contact");
  const locale = useLocale();
  const { token, round, setToken, reset: newToken } = useTurnstile();
  const { failure, submit, fail } = useSubmission();
  const [sent, setSent] = useState(false);
  const { control, handleSubmit, formState, reset } = useForm<Values>({
    resolver: zodResolver(contactFormSchema),
    defaultValues: empty,
  });

  if (!process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY) return <Alert variant="warning" title={t("closed")} />;

  if (sent) {
    return (
      <div className="flex flex-col items-center gap-4">
        <Alert variant="success" title={t("sentTitle")} className="w-full">
          <p>{t("sentText")}</p>
        </Alert>
        <Button variant="secondary" size="lg" onClick={() => setSent(false)}>
          {t("another")}
        </Button>
      </div>
    );
  }

  const formatError = (key: string) =>
    t(`validation.${key as ContactValidationKey}`, { min: contactLimits.messageMin, max: contactLimits.messageMax });

  const explain = ({ code, retryAfterSeconds = 60 }: Failure) => {
    if (code === "network") return t("errors.network");
    if (code === "CAPTCHA_REQUIRED") return t("errors.captcha");
    if (code === "RATE_LIMITED") return t("errors.rateLimited", { minutes: Math.max(1, Math.ceil(retryAfterSeconds / 60)) });
    return t("errors.generic");
  };

  const send = async (values: Values, homepage: string) => {
    if (!token) return fail({ code: "CAPTCHA_REQUIRED" });
    const ok = await submit(() => sendContactAction({ ...values, homepage, captchaToken: token }));
    // Un jeton anti-robot ne sert qu'une fois.
    newToken();
    if (ok) {
      reset(empty);
      setSent(true);
    }
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    // Le champ piège est lu dans la page elle-même : un robot peut le remplir sans le moindre événement.
    const homepage = String(new FormData(event.currentTarget).get("homepage") ?? "");
    void handleSubmit((values) => send(values, homepage))(event);
  };

  return (
    <form method="post" noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
      <FormField control={control} name="fullName" label={t("fields.fullName")} formatError={formatError}>
        {(field, attributes) => <Input {...field} {...attributes} autoComplete="name" className="min-h-14" />}
      </FormField>
      <FormField control={control} name="email" label={t("fields.email")} formatError={formatError}>
        {(field, attributes) => (
          <Input
            {...field}
            {...attributes}
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            className="min-h-14"
          />
        )}
      </FormField>
      <FormField control={control} name="subject" label={t("fields.subject")} formatError={formatError}>
        {(field, attributes) => <Input {...field} {...attributes} className="min-h-14" />}
      </FormField>
      <FormField
        control={control}
        name="message"
        label={t("fields.message")}
        hint={t("messageHint", { max: contactLimits.messageMax })}
        formatError={formatError}
      >
        {(field, attributes) => <Textarea {...field} {...attributes} rows={6} />}
      </FormField>

      {/* Champ piège : hors de l'écran, hors du clavier et des lecteurs d'écran. Un robot le remplit. */}
      <div aria-hidden className="sr-only">
        <label htmlFor="contact-homepage">{t("fields.homepage")}</label>
        <input id="contact-homepage" name="homepage" type="text" tabIndex={-1} autoComplete="off" />
      </div>

      <TurnstileWidget round={round} onToken={setToken} locale={locale} />
      {failure?.code === "outdated" ? (
        <ReloadAlert title={t("errors.outdated")} action={t("errors.reload")} />
      ) : (
        failure && <Alert variant="error" title={explain(failure)} />
      )}
      <Button type="submit" size="lg" icon={Send} loading={formState.isSubmitting} className="w-full">
        {t("submit")}
      </Button>
    </form>
  );
}
