"use client";

import { CalendarDays, Camera, Globe, MapPin, Send, TreeDeciduous, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useForm, useWatch } from "react-hook-form";

import { Skeleton } from "@/components/ui/skeleton";
import { StepIndicator } from "@/components/ui/step-indicator";
import { newClientId } from "@/lib/offline/client-id";
import { createDraftStore, type PlantationFields } from "@/lib/offline/draft";
import type { PreparedPhoto } from "@/lib/offline/prepare-photo";
import { getPlantationSubmitter, type SubmitFailure, type SubmitResult } from "@/lib/offline/submitter";
import {
  emptyFields,
  firstInvalidStep,
  stepIds,
  toSubmissionData,
  validateStep,
  type FieldErrors,
  type FormErrorKey,
  type StepId,
} from "@/lib/validations/plantation-form";
import type { Planter } from "@/services/plantations/planter";

import { Confirmation } from "./confirmation";
import { DetailsStep } from "./details-step";
import { PhotoStep } from "./photo-step";
import { PlaceStep } from "./place-step";
import { PositionStep } from "./position-step";
import { SummaryStep } from "./summary-step";
import { TreeStep } from "./tree-step";

const icons: Record<StepId, LucideIcon> = {
  photo: Camera,
  position: MapPin,
  tree: TreeDeciduous,
  place: Globe,
  details: CalendarDays,
  summary: Send,
};

type PlantWizardProps = { userId: string; planter: Planter };

const never = () => () => {};

/** L'assistant « Planter un arbre ». Il n'existe que dans le navigateur : son brouillon s'y trouve. */
export function PlantWizard(props: PlantWizardProps) {
  const hydrated = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );

  if (!hydrated) {
    return (
      <div aria-busy className="flex flex-col gap-6">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }
  return <Wizard {...props} />;
}

function Wizard({ userId, planter }: PlantWizardProps) {
  const t = useTranslations("plant");
  const [store] = useState(() => createDraftStore(userId));
  const [restored] = useState(() => store.load());
  const [clientId, setClientId] = useState(() => restored?.draft.clientId ?? newClientId());
  const [photo, setPhoto] = useState(() => restored?.photo ?? null);
  // Sans sa photo, un brouillon reprend au début : c'est la seule chose à refaire.
  const [step, setStep] = useState(() => (restored?.photo ? Math.min(restored.draft.step, stepIds.length - 1) : 0));
  const [photoError, setPhotoError] = useState<FormErrorKey | null>(null);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<SubmitFailure | null>(null);
  const [outcome, setOutcome] = useState<Exclude<SubmitResult, SubmitFailure> | null>(null);
  // Deux appuis très rapprochés arrivent avant que le bouton ne soit redessiné désactivé.
  const running = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useForm<PlantationFields>({ defaultValues: restored?.draft.fields ?? emptyFields(new Date()) });
  const fields = useWatch({ control: form.control }) as PlantationFields;

  useEffect(() => {
    if (!outcome) store.save({ clientId, step, fields });
  }, [outcome, store, clientId, step, fields]);

  // Une erreur disparaît dès que la personne retouche le champ.
  useEffect(
    () =>
      form.subscribe({
        formState: { values: true },
        callback: ({ name }) => {
          if (name) form.clearErrors(name as keyof PlantationFields);
        },
      }),
    [form],
  );

  // Un nouvel écran s'ouvre en haut, et son titre est annoncé.
  const screen = outcome ? "done" : stepIds[step];
  const shown = useRef(screen);
  useEffect(() => {
    if (shown.current === screen) return;
    shown.current = screen;
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [screen]);

  function show(errors: FieldErrors) {
    form.clearErrors();
    setPhotoError(errors.photo ?? null);
    const names = (Object.keys(errors) as (keyof FieldErrors)[]).filter((name) => name !== "photo");
    for (const name of names) form.setError(name, { message: errors[name]! });
    const [first] = names;
    // Après le rendu : le champ est peut-être dans un volet qui vient de s'ouvrir.
    if (first) requestAnimationFrame(() => form.setFocus(first));
  }

  function next() {
    const errors = validateStep(stepIds[step]!, form.getValues(), photo !== null, new Date());
    show(errors);
    if (Object.keys(errors).length === 0) setStep(step + 1);
  }

  function open(index: number) {
    setFailure(null);
    setPhotoError(null);
    form.clearErrors();
    setStep(index);
  }

  async function plant() {
    if (running.current) return;

    const values = form.getValues();
    const invalid = firstInvalidStep(values, photo !== null, new Date());
    if (invalid) {
      open(stepIds.indexOf(invalid.step));
      show(invalid.errors);
      return;
    }
    if (!photo) return;

    running.current = true;
    setSending(true);
    setFailure(null);
    const result = await getPlantationSubmitter().submit({
      clientId,
      photo: photo.blob,
      data: toSubmissionData(values, photo.location),
    });
    setSending(false);

    if (result.status === "failed") {
      running.current = false;
      setFailure(result);
      return;
    }
    // L'arbre est parti : son brouillon et son identifiant d'envoi ne serviront plus.
    store.clear();
    setOutcome(result);
  }

  function again() {
    store.clear();
    form.reset(emptyFields(new Date()));
    setClientId(newClientId());
    setPhoto(null);
    setOutcome(null);
    open(0);
    running.current = false;
  }

  function keepPhoto(prepared: PreparedPhoto) {
    setPhoto(prepared);
    setPhotoError(null);
    void store.savePhoto(prepared);
  }

  if (outcome) return <Confirmation outcome={outcome} onAgain={again} headingRef={heading} />;

  const id = stepIds[step]!;
  const back = () => open(step - 1);
  const navigation = { form, onBack: back, onNext: next };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <StepIndicator
          compact
          steps={stepIds.map((each) => ({ label: t(`steps.${each}`), icon: icons[each] }))}
          current={step}
          label={t("steps.label")}
          completedLabel={t("steps.completed")}
        />
        <p className="text-center text-caption text-gray md:hidden">
          {t("steps.progress", { current: step + 1, total: stepIds.length, name: t(`steps.${id}`) })}
        </p>
      </div>

      {id === "photo" && (
        <PhotoStep
          photo={photo}
          error={photoError}
          onPhoto={keepPhoto}
          onError={setPhotoError}
          onNext={next}
          headingRef={heading}
        />
      )}
      {id === "position" && <PositionStep {...navigation} headingRef={heading} />}
      {id === "tree" && <TreeStep {...navigation} headingRef={heading} />}
      {id === "place" && <PlaceStep {...navigation} headingRef={heading} profileCountry={planter.countryCode} />}
      {id === "details" && <DetailsStep {...navigation} headingRef={heading} />}
      {id === "summary" && photo && (
        <SummaryStep
          fields={fields}
          photo={photo}
          planterName={planter.name}
          sending={sending}
          failure={failure}
          onBack={back}
          onPlant={plant}
          onEdit={(target) => open(stepIds.indexOf(target))}
          headingRef={heading}
        />
      )}
    </div>
  );
}
