"use client";

import { Earth, Globe, RefreshCw } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, type Ref } from "react";
import { useWatch, type UseFormReturn } from "react-hook-form";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import type { PlantationFields } from "@/lib/offline/draft";
import { parseCoordinate, type FormErrorKey } from "@/lib/validations/plantation-form";
import type { CountryList } from "@/services/plantations/reference-lists";

import { BackButton, NextButton, StepScreen } from "./step-screen";
import { useReferenceList } from "./use-reference-list";

type PlaceStepProps = {
  form: UseFormReturn<PlantationFields>;
  /** Pays du profil, proposé quand la position ne dit rien. */
  profileCountry: string | null;
  onBack: () => void;
  onNext: () => void;
  headingRef: Ref<HTMLHeadingElement>;
};

async function countryAt(fields: PlantationFields): Promise<string | null> {
  const latitude = parseCoordinate(fields.latitude, 90);
  const longitude = parseCoordinate(fields.longitude, 180);
  if (latitude === null || longitude === null) return null;

  try {
    const response = await fetch("/api/references/country-at", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ latitude, longitude }),
    });
    if (!response.ok) return null;
    return ((await response.json()) as { data: { code: string | null } }).data.code;
  } catch {
    // Une proposition de confort : sans réseau, la personne choisit elle-même.
    return null;
  }
}

export function PlaceStep({ form, profileCountry, onBack, onNext, headingRef }: PlaceStepProps) {
  const t = useTranslations("plant");
  const locale = useLocale();
  const { control } = form;
  const list = useReferenceList<CountryList>(`/api/references/countries?locale=${locale}`);
  const [code, continent] = useWatch({ control, name: ["countryCode", "continentName"] });
  const data = list.status === "ready" ? list.data : null;

  const choose = useCallback(
    (from: CountryList, chosen: string) => {
      const country = from.countries.find((candidate) => candidate.code === chosen);
      form.clearErrors("countryCode");
      form.setValue("countryCode", country?.code ?? "");
      form.setValue("countryName", country?.name ?? "");
      form.setValue("continentName", country ? (from.continents[country.continent] ?? "") : "");
    },
    [form],
  );

  useEffect(() => {
    if (!data || form.getValues("countryCode")) return;

    let cancelled = false;
    void countryAt(form.getValues()).then((located) => {
      // Entre-temps, la personne a pu choisir elle-même.
      if (cancelled || form.getValues("countryCode")) return;
      const proposed = [located, profileCountry].find((candidate) =>
        data.countries.some((country) => country.code === candidate),
      );
      if (proposed) choose(data, proposed);
    });
    return () => {
      cancelled = true;
    };
  }, [data, form, profileCountry, choose]);

  const formatError = (key: string) => t(`errors.${key as FormErrorKey}`);

  return (
    <StepScreen
      icon={Globe}
      title={t("place.title")}
      instruction={t("place.instruction")}
      speech={t("place.speech")}
      headingRef={headingRef}
      actions={
        <>
          <BackButton onClick={onBack} />
          <NextButton onClick={onNext} />
        </>
      }
    >
      {list.status === "loading" && (
        <div className="flex justify-center py-6">
          <Spinner label={t("place.loading")} />
        </div>
      )}
      {list.status === "failed" && (
        <>
          <Alert variant="warning" title={t("lists.failed")}>
            {t("lists.failedHelp")}
          </Alert>
          <Button variant="secondary" icon={RefreshCw} onClick={list.retry} className="w-full">
            {t("lists.retry")}
          </Button>
        </>
      )}
      {data && (
        <FormField control={control} name="countryCode" label={t("place.country")} formatError={formatError}>
          {(field, attributes) => (
            <Select
              {...field}
              {...attributes}
              onChange={(event) => choose(data, event.target.value)}
              className="min-h-14"
            >
              <option value="">{t("place.countryPlaceholder")}</option>
              {data.countries.map((country) => (
                <option key={country.code} value={country.code}>
                  {country.name}
                </option>
              ))}
            </Select>
          )}
        </FormField>
      )}
      {code && continent && (
        <p className="flex items-center gap-3 text-body text-dark">
          <Earth aria-hidden className="size-8 shrink-0 text-primary" />
          {t("place.continent", { name: continent })}
        </p>
      )}
      <FormField control={control} name="city" label={t("place.city")} formatError={formatError}>
        {(field, attributes) => (
          <Input {...field} {...attributes} autoComplete="address-level2" autoCapitalize="words" className="min-h-14" />
        )}
      </FormField>
    </StepScreen>
  );
}
