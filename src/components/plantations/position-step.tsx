"use client";

import { LocateFixed, MapPin, Pencil, ShieldQuestion } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, type Ref } from "react";
import { useFormState, useWatch, type UseFormReturn } from "react-hook-form";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { currentPosition, type PositionResult } from "@/lib/geolocation/browser-position";
import type { PlantationFields } from "@/lib/offline/draft";
import { formatCoordinate, type FormErrorKey } from "@/lib/validations/plantation-form";

import { BackButton, NextButton, StepScreen } from "./step-screen";

type PositionStepProps = {
  form: UseFormReturn<PlantationFields>;
  onBack: () => void;
  onNext: () => void;
  headingRef: Ref<HTMLHeadingElement>;
};

type Failure = Extract<PositionResult, { ok: false }>["reason"];

export function PositionStep({ form, onBack, onNext, headingRef }: PositionStepProps) {
  const t = useTranslations("plant");
  const locale = useLocale();
  const { control } = form;
  const [searching, setSearching] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [opened, setOpened] = useState(false);
  const { errors } = useFormState({ control });
  const [source, accuracy, latitude] = useWatch({ control, name: ["locationSource", "accuracy", "latitude"] });
  const found = source === "gps" && latitude !== "";

  async function locate() {
    setSearching(true);
    setFailure(null);
    const result = await currentPosition();
    setSearching(false);
    if (!result.ok) {
      setFailure(result.reason);
      setOpened(true);
      return;
    }

    form.clearErrors(["latitude", "longitude"]);
    form.setValue("latitude", formatCoordinate(result.latitude, locale));
    form.setValue("longitude", formatCoordinate(result.longitude, locale));
    form.setValue("locationSource", "gps");
    form.setValue("accuracy", result.accuracy);
  }

  /** Une coordonnée touchée à la main n'est plus celle du GPS, et n'a plus sa précision. */
  function markManual() {
    form.setValue("locationSource", "manual");
    form.setValue("accuracy", null);
  }

  const formatError = (key: string) => t(`errors.${key as FormErrorKey}`);
  const coordinate = (name: "latitude" | "longitude") => (
    <FormField
      control={control}
      name={name}
      label={t(`position.${name}`)}
      hint={t(`position.${name}Hint`)}
      formatError={formatError}
    >
      {(field, attributes) => (
        <Input
          {...field}
          {...attributes}
          onChange={(event) => {
            field.onChange(event);
            markManual();
          }}
          // Pas de clavier « decimal » : sur iPhone, il n'a pas le signe moins.
          type="text"
          autoComplete="off"
          spellCheck={false}
          className="min-h-14"
        />
      )}
    </FormField>
  );

  return (
    <StepScreen
      icon={MapPin}
      title={t("position.title")}
      instruction={t("position.instruction")}
      speech={t("position.speech")}
      headingRef={headingRef}
      actions={
        <>
          <BackButton onClick={onBack} />
          <NextButton onClick={onNext} disabled={searching} />
        </>
      }
    >
      {found ? (
        <Alert variant="success" title={t("position.found")}>
          {accuracy !== null && t("position.accuracy", { meters: accuracy })}
        </Alert>
      ) : (
        !failure && (
          <p className="flex items-start gap-3 rounded-lg bg-primary-soft p-4 text-body text-dark">
            <ShieldQuestion aria-hidden className="size-8 shrink-0 text-primary" />
            {t("position.permission")}
          </p>
        )
      )}
      {failure && (
        <Alert variant="warning" title={t(`position.${failure}`)}>
          {t(`position.${failure}Help`)}
        </Alert>
      )}

      <Button
        size="lg"
        variant={found ? "secondary" : "primary"}
        icon={LocateFixed}
        loading={searching}
        onClick={locate}
        className="min-h-16 w-full px-4"
      >
        {t("position.use")}
      </Button>

      {/* Ouvert d'office quand une coordonnée est à corriger : l'erreur doit se voir. */}
      <details
        open={opened || Boolean(errors.latitude || errors.longitude)}
        onToggle={(event) => setOpened(event.currentTarget.open)}
        className="rounded-md border border-border"
      >
        <summary className="flex min-h-12 cursor-pointer items-center gap-2 rounded-md px-4 text-button text-primary">
          <Pencil aria-hidden className="size-5 shrink-0" />
          {t("position.manual")}
        </summary>
        <div className="flex flex-col gap-4 p-4">
          {coordinate("latitude")}
          {coordinate("longitude")}
        </div>
      </details>
    </StepScreen>
  );
}
