"use client";

import { CreditCard, Leaf, Smartphone, Sprout, TreeDeciduous, TreePine, Trees } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { useForm, useWatch, type Resolver } from "react-hook-form";
import type { z } from "zod";

import { TurnstileWidget, useTurnstile } from "@/components/auth/turnstile";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { SponsorIcon } from "@/components/ui/sponsor-icon";
import { donationLimits } from "@/constants/limits";
import { amountBounds, chosenAmount, isAllowedAmount } from "@/lib/payments/donation-amount";
import { currencyOfMethod, formatMoney, offeredMethods, toMinor } from "@/lib/payments/money";
import { socialRequest as apiRequest, type SocialFailure as Failure } from "@/lib/social/client";
import { cn } from "@/lib/utils/cn";
import type { donationFormSchema, DonationValidationKey } from "@/lib/validations/donation";

type Values = z.input<typeof donationFormSchema>;

// La validation ne sert qu'à l'envoi : la demander plus tard allège l'ouverture de la page d'un
// tiers, sur laquelle on arrive souvent avec une connexion faible.
const loadValidation = () => Promise.all([import("@hookform/resolvers/zod"), import("@/lib/validations/donation")]);

const resolver: Resolver<Values, unknown, z.output<typeof donationFormSchema>> = async (values, context, options) => {
  const [{ zodResolver }, schemas] = await loadValidation();
  return zodResolver(schemas.donationFormSchema)(values, context, options);
};

/** Une pousse, puis de plus en plus d'arbres : le montant se reconnaît sans lire. */
const presetIcons = [Sprout, Leaf, TreeDeciduous, TreePine, Trees];
const methodIcons = { card: CreditCard, mobileMoney: Smartphone };

const choice =
  "flex h-full cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-border bg-surface p-3 text-center transition-colors " +
  "hover:border-primary peer-checked:border-primary peer-checked:bg-primary-soft peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary";

const defaultMethod = offeredMethods[0] ?? "mobileMoney";
const suggested = (() => {
  const { presets, suggested: amount } = donationLimits.currencies[currencyOfMethod[defaultMethod]];
  return (presets as readonly number[]).indexOf(amount);
})();

/**
 * Le formulaire de don. Il ne fait que demander : le serveur recalcule le montant, ouvre la page de
 * paiement, et rien n'est confirmé avant sa propre vérification auprès de SasPay.
 */
export function DonateForm() {
  const t = useTranslations("donate");
  const locale = useLocale();
  const { token, round, setToken, reset: newToken } = useTurnstile();
  const [failure, setFailure] = useState<Failure | null>(null);
  const [leaving, setLeaving] = useState(false);
  const { control, handleSubmit, formState, setValue, getValues } = useForm<Values, unknown, z.output<typeof donationFormSchema>>({
    resolver,
    defaultValues: { method: defaultMethod, preset: suggested, custom: "", name: "", email: "" },
  });
  const [method, preset, custom] = useWatch({ control, name: ["method", "preset", "custom"] });

  // Une personne connectée n'a pas à retaper son nom ni son adresse.
  useEffect(() => {
    let active = true;
    void apiRequest<{ name: string; email: string } | null>("/api/donations/donor").then((result) => {
      if (!active || !result.ok || !result.data) return;
      if (!getValues("name")) setValue("name", result.data.name);
      if (!getValues("email")) setValue("email", result.data.email);
    });
    return () => {
      active = false;
    };
  }, [getValues, setValue]);

  // Retour par le bouton « précédent » depuis la page de paiement : le formulaire redevient utilisable.
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setLeaving(false);
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  if (!process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY) return <Alert variant="warning" title={t("closed")} />;

  const currency = currencyOfMethod[method];
  const currencyName = t(`currency.${currency}`);
  const money = (units: number) => formatMoney(toMinor(units), currency, locale);
  const amount = chosenAmount({ method, preset, custom });
  const validAmount = amount !== null && isAllowedAmount(method, amount);

  const formatError = (key: string) => {
    const { min, max } = amountBounds(method);
    return t(`validation.${key as DonationValidationKey}`, { min: money(min), max: money(max) });
  };

  const explain = ({ code, retryAfterSeconds = 60 }: Failure) => {
    if (code === "network") return t("errors.network");
    if (code === "CAPTCHA_REQUIRED") return t("errors.captcha");
    if (code === "RATE_LIMITED") return t("errors.rateLimited", { minutes: Math.max(1, Math.ceil(retryAfterSeconds / 60)) });
    if (code === "SERVICE_UNAVAILABLE") return t("errors.unavailable");
    if (code === "FEATURE_CLOSED") return t("errors.closed");
    return t("errors.generic");
  };

  const send = async (values: Values) => {
    if (!token) return setFailure({ ok: false, code: "CAPTCHA_REQUIRED" });
    setFailure(null);
    const result = await apiRequest<{ checkoutUrl: string }>("/api/donations", {
      method: "POST",
      body: {
        method: values.method,
        amount: chosenAmount(values),
        name: values.name,
        email: values.email,
        locale,
        captchaToken: token,
      },
    });
    // Un jeton anti-robot ne sert qu'une fois.
    newToken();
    if (!result.ok) return setFailure(result);
    setLeaving(true);
    window.location.assign(result.data.checkoutUrl);
  };

  const presets = donationLimits.currencies[currency].presets;

  return (
    <form
      method="post"
      noValidate
      // Dès que la personne touche au formulaire : à l'envoi, la validation est déjà là.
      onFocus={() => void loadValidation().catch(() => {})}
      onSubmit={(event) => void handleSubmit(send)(event).catch(() => setFailure({ ok: false, code: "network" }))}
      className="flex w-full flex-col gap-6"
    >
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-3 text-button text-dark">{t("amount", { currency: currencyName })}</legend>
        {/* Sur un téléphone : trois montants, puis deux plus larges, sans case vide. */}
        <div className="grid grid-cols-6 gap-2 sm:grid-cols-5">
          {presets.map((value, index) => {
            const Icon = presetIcons[index] ?? Sprout;
            const checked = custom === "" && preset === index;
            return (
              <label key={value} className={cn("flex min-h-24 sm:col-span-1", index < 3 ? "col-span-2" : "col-span-3")}>
                <input
                  type="radio"
                  name="preset"
                  className="peer sr-only"
                  checked={checked}
                  onChange={() => {
                    setValue("preset", index);
                    setValue("custom", "", { shouldValidate: formState.isSubmitted });
                  }}
                />
                <span className={cn(choice, "w-full")}>
                  <Icon aria-hidden className="size-7 shrink-0 text-primary" />
                  <span className="text-button text-dark">{money(value)}</span>
                </span>
              </label>
            );
          })}
        </div>
        <FormField control={control} name="custom" label={t("custom", { currency: currencyName })} formatError={formatError}>
          {(field, attributes) => (
            <Input {...field} {...attributes} inputMode="numeric" autoComplete="off" className="min-h-14" />
          )}
        </FormField>
      </fieldset>

      <fieldset>
        <legend className="mb-3 text-button text-dark">{t("method")}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {offeredMethods.map((key) => {
            const Icon = methodIcons[key];
            return (
              <label key={key} className="flex">
                <input
                  type="radio"
                  name="method"
                  className="peer sr-only"
                  checked={method === key}
                  onChange={() => {
                    setValue("method", key);
                    // Le montant saisi était dans l'autre devise.
                    setValue("custom", "");
                  }}
                />
                <span className={cn(choice, "w-full")}>
                  <Icon aria-hidden className="size-9 shrink-0 text-primary" />
                  <span className="text-button text-dark">{t(`methods.${key}.name`)}</span>
                  <span className="text-caption text-gray">{t(`methods.${key}.detail`)}</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-3 text-button text-dark">{t("donor")}</legend>
        <FormField control={control} name="name" label={t("fields.name")} formatError={formatError}>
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
      </fieldset>

      <TurnstileWidget round={round} onToken={setToken} locale={locale} />
      {failure && <Alert variant="error" title={explain(failure)} />}
      <Button type="submit" variant="accent" size="lg" icon={SponsorIcon} loading={formState.isSubmitting || leaving} className="w-full">
        {validAmount ? t("submit", { amount: money(amount) }) : t("submitEmpty")}
      </Button>
      <p className="text-center text-caption text-gray">{t("secure")}</p>
    </form>
  );
}
