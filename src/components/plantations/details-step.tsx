"use client";

import { CalendarDays } from "lucide-react";
import { useTranslations } from "next-intl";
import type { Ref } from "react";
import { useWatch, type UseFormReturn } from "react-hook-form";

import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { PlantationFields } from "@/lib/offline/draft";
import { MESSAGE_MAX_LENGTH, plantedOnBounds } from "@/lib/validations/plantation";
import { localDate, type FormErrorKey } from "@/lib/validations/plantation-form";

import { BackButton, NextButton, StepScreen } from "./step-screen";

type DetailsStepProps = {
  form: UseFormReturn<PlantationFields>;
  onBack: () => void;
  onNext: () => void;
  headingRef: Ref<HTMLHeadingElement>;
  /** Date d'un arbre qu'on corrige : elle reste proposée, même si elle est devenue ancienne. */
  declared?: string | undefined;
};

export function DetailsStep({ form, onBack, onNext, headingRef, declared }: DetailsStepProps) {
  const t = useTranslations("plant");
  const { control } = form;
  const message = useWatch({ control, name: "message" });
  const now = new Date();
  const { min } = plantedOnBounds(now);
  const formatError = (key: string) => t(`errors.${key as FormErrorKey}`);

  return (
    <StepScreen
      icon={CalendarDays}
      title={t("details.title")}
      instruction={t("details.instruction")}
      speech={t("details.speech")}
      headingRef={headingRef}
      actions={
        <>
          <BackButton onClick={onBack} />
          <NextButton onClick={onNext} />
        </>
      }
    >
      <FormField control={control} name="plantedOn" label={t("details.date")} formatError={formatError}>
        {(field, attributes) => (
          <Input
            {...field}
            {...attributes}
            type="date"
            min={declared && declared < min ? declared : min}
            max={localDate(now)}
            className="min-h-14"
          />
        )}
      </FormField>
      <FormField
        control={control}
        name="message"
        label={t("details.message")}
        hint={t("details.counter", { count: [...message].length, max: MESSAGE_MAX_LENGTH })}
        formatError={formatError}
      >
        {(field, attributes) => <Textarea {...field} {...attributes} />}
      </FormField>
    </StepScreen>
  );
}
