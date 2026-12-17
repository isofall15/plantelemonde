"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Save } from "lucide-react";
import { useTranslations } from "next-intl";
import { useForm, useWatch, type Control } from "react-hook-form";

import { TextField } from "@/components/auth/fields";
import { FormError } from "@/components/auth/form-error";
import { useSubmission } from "@/components/auth/use-submission";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { Locale } from "@/i18n/locales";
import type { LanguageOption } from "@/lib/utils/format";
import type { ValidationKey } from "@/lib/validations/auth";
import { BIO_MAX_LENGTH, profileFormSchema, type ProfileFormValues } from "@/lib/validations/profile";
import { updateProfileAction } from "@/services/profile/actions";

type ProfileFormProps = {
  initial: ProfileFormValues;
  countries: readonly { code: string; name: string }[];
  languages: readonly LanguageOption<Locale>[];
};

function BioField({ control }: { control: Control<ProfileFormValues> }) {
  const t = useTranslations("dashboard.profile");
  const auth = useTranslations("auth");
  const bio = useWatch({ control, name: "bio" });

  return (
    <FormField
      control={control}
      name="bio"
      label={t("bio")}
      hint={t("bioCounter", { count: [...bio].length, max: BIO_MAX_LENGTH })}
      formatError={(key) => auth(`validation.${key as ValidationKey}`)}
    >
      {(field, attributes) => <Textarea {...field} {...attributes} />}
    </FormField>
  );
}

export function ProfileForm({ initial, countries, languages }: ProfileFormProps) {
  const t = useTranslations("dashboard.profile");
  const auth = useTranslations("auth");
  const { failure, leaving, submit } = useSubmission();
  const { control, handleSubmit, formState } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: initial,
  });

  const onSubmit = handleSubmit(async (values) => {
    await submit(() => updateProfileAction(values));
  });

  return (
    <form method="post" noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
      <TextField control={control} name="firstName" label={auth("fields.firstName")} autoComplete="given-name" />
      <TextField control={control} name="lastName" label={auth("fields.lastName")} autoComplete="family-name" />
      <FormField control={control} name="countryCode" label={t("country")}>
        {(field, attributes) => (
          <Select {...field} {...attributes} className="min-h-14">
            <option value="">{t("noCountry")}</option>
            {countries.map(({ code, name }) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </Select>
        )}
      </FormField>
      <TextField control={control} name="city" label={t("city")} autoComplete="address-level2" />
      <BioField control={control} />
      <FormField control={control} name="locale" label={t("language")}>
        {(field, attributes) => (
          <Select {...field} {...attributes} className="min-h-14">
            {languages.map(({ locale, label }) => (
              <option key={locale} value={locale} lang={locale}>
                {label}
              </option>
            ))}
          </Select>
        )}
      </FormField>
      <p className="text-caption text-gray">{t("visibility")}</p>
      <FormError failure={failure} />
      <Button type="submit" size="lg" icon={Save} loading={formState.isSubmitting || leaving} className="w-full">
        {t("save")}
      </Button>
    </form>
  );
}
