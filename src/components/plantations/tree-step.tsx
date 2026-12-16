"use client";

import { CircleAlert, RefreshCw, TreeDeciduous } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState, type Ref } from "react";
import { useFormState, useWatch, type UseFormReturn } from "react-hook-form";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import type { PlantationFields } from "@/lib/offline/draft";
import type { FormErrorKey } from "@/lib/validations/plantation-form";
import type { TreeTypeOption } from "@/services/plantations/reference-lists";

import { BackButton, NextButton, StepScreen } from "./step-screen";
import { useReferenceList } from "./use-reference-list";

type TreeStepProps = {
  form: UseFormReturn<PlantationFields>;
  onBack: () => void;
  onNext: () => void;
  headingRef: Ref<HTMLHeadingElement>;
};

/** « Néré » se trouve en tapant « nere ». */
const searchable = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase();

export function TreeStep({ form, onBack, onNext, headingRef }: TreeStepProps) {
  const t = useTranslations("plant");
  const locale = useLocale();
  const { control } = form;
  const list = useReferenceList<TreeTypeOption[]>(`/api/references/tree-types?locale=${locale}`);
  const [search, setSearch] = useState("");
  const searchId = useId();
  const [selected, isOther] = useWatch({ control, name: ["treeTypeId", "treeIsOther"] });
  const { errors } = useFormState({ control });

  function choose(option: TreeTypeOption) {
    form.clearErrors(["treeTypeId", "otherTreeLabel"]);
    form.setValue("treeTypeId", option.id);
    form.setValue("treeName", option.name);
    form.setValue("treeIsOther", Boolean(option.other));
  }

  const nameField = (onType?: () => void) => (
    <FormField
      control={control}
      name="otherTreeLabel"
      label={t("tree.otherLabel")}
      formatError={(key) => t(`errors.${key as FormErrorKey}`)}
    >
      {(field, attributes) => (
        <Input
          {...field}
          {...attributes}
          onChange={(event) => {
            field.onChange(event);
            onType?.();
          }}
          className="min-h-14"
        />
      )}
    </FormField>
  );

  function content() {
    if (list.status === "loading") {
      return (
        <div className="flex justify-center py-6">
          <Spinner label={t("tree.loading")} />
        </div>
      );
    }

    if (list.status === "failed") {
      // Sans la liste, l'arbre se déclare quand même, par son nom : le serveur le range en « Autre ».
      return (
        <>
          <Alert variant="warning" title={t("lists.failed")}>
            {t("lists.failedHelp")}
          </Alert>
          <Button variant="secondary" icon={RefreshCw} onClick={list.retry} className="w-full">
            {t("lists.retry")}
          </Button>
          {nameField(() => {
            form.setValue("treeTypeId", null);
            form.setValue("treeIsOther", true);
          })}
        </>
      );
    }

    const wanted = searchable(search.trim());
    const shown = list.data.filter((option) => option.other || searchable(option.name).includes(wanted));
    const nothingFound = shown.every((option) => option.other);

    return (
      <>
        <div className="flex flex-col gap-2">
          <Label htmlFor={searchId}>{t("tree.search")}</Label>
          <Input
            id={searchId}
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            autoComplete="off"
            className="min-h-14"
          />
        </div>
        <div aria-live="polite" className="empty:-mt-6">
          {nothingFound && <p className="text-body text-gray">{t("tree.none")}</p>}
        </div>
        <fieldset aria-invalid={Boolean(errors.treeTypeId)}>
          <legend className="sr-only">{t("tree.list")}</legend>
          <div className="flex max-h-80 flex-col gap-2 overflow-y-auto p-1">
            {shown.map((option) => (
              <label
                key={option.id}
                className="flex min-h-14 cursor-pointer items-center gap-3 rounded-md border border-border bg-surface px-4 py-2 text-body text-dark has-checked:border-primary has-checked:bg-primary-soft"
              >
                <input
                  type="radio"
                  name="tree"
                  checked={selected === option.id}
                  onChange={() => choose(option)}
                  className="size-6 shrink-0 accent-primary"
                />
                {option.name}
              </label>
            ))}
          </div>
        </fieldset>
        <div aria-live="polite" className="empty:-mt-6">
          {errors.treeTypeId && (
            <p className="flex items-start gap-2 text-caption text-error-text">
              <CircleAlert aria-hidden className="size-5 shrink-0" />
              {t("errors.treeRequired")}
            </p>
          )}
        </div>
        {isOther && nameField()}
      </>
    );
  }

  return (
    <StepScreen
      icon={TreeDeciduous}
      title={t("tree.title")}
      instruction={t("tree.instruction")}
      speech={t("tree.speech")}
      headingRef={headingRef}
      actions={
        <>
          <BackButton onClick={onBack} />
          <NextButton onClick={onNext} />
        </>
      }
    >
      {content()}
    </StepScreen>
  );
}
