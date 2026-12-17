"use client";

import { CalendarDays, Camera, Globe, MapPin, Send, TreeDeciduous, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useForm, useWatch } from "react-hook-form";

import { Skeleton } from "@/components/ui/skeleton";
import { StepIndicator } from "@/components/ui/step-indicator";
import { useRouter } from "@/i18n/navigation";
import { newClientId } from "@/lib/offline/client-id";
import { createDraftStore, type PlantationFields, type StoredPhoto } from "@/lib/offline/draft";
import type { PreparedPhoto } from "@/lib/offline/prepare-photo";
import {
  createApiReviser,
  getPlantationSubmitter,
  type SubmitFailure,
  type SubmitResult,
} from "@/lib/offline/submitter";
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

/** L'arbre déjà déclaré sur lequel l'assistant s'ouvre, pour le corriger et le renvoyer. */
export type Revision = {
  id: string;
  fields: PlantationFields;
  photo: StoredPhoto | null;
  /** Ce que la modération en a dit. */
  note: string | null;
};

type PlantWizardProps = { userId: string; planter: Planter; revision?: Revision };

const SUMMARY = stepIds.length - 1;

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

function Wizard({ userId, planter, revision }: PlantWizardProps) {
  const t = useTranslations("plant");
  const router = useRouter();
  // Une correction a son propre brouillon : elle ne touche pas à un arbre en cours de déclaration.
  const [store] = useState(() => createDraftStore(revision ? `${userId}:${revision.id}` : userId));
  const [restored] = useState(() => store.load());
  const [clientId, setClientId] = useState(() => restored?.draft.clientId ?? newClientId());
  const [photo, setPhoto] = useState(() => restored?.photo ?? null);
  const kept = revision?.photo ?? null;
  const hasPhoto = photo !== null || kept !== null;
  const declared = revision?.fields.plantedOn;
  const [step, setStep] = useState(() => {
    // Une correction s'ouvre sur le récapitulatif : tout est déjà rempli.
    if (revision) return restored ? Math.min(restored.draft.step, SUMMARY) : SUMMARY;
    // Sans sa photo, un brouillon reprend au début : c'est la seule chose à refaire.
    return restored?.photo ? Math.min(restored.draft.step, SUMMARY) : 0;
  });
  const [photoError, setPhotoError] = useState<FormErrorKey | null>(null);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<SubmitFailure | null>(null);
  const [outcome, setOutcome] = useState<Exclude<SubmitResult, SubmitFailure> | null>(null);
  const back = revision
    ? { pathname: "/dashboard/plantations/[id]" as const, params: { id: revision.id } }
    : null;
  // Deux appuis très rapprochés arrivent avant que le bouton ne soit redessiné désactivé.
  const running = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useForm<PlantationFields>({
    defaultValues: restored?.draft.fields ?? revision?.fields ?? emptyFields(new Date()),
  });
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
    const errors = validateStep(stepIds[step]!, form.getValues(), hasPhoto, new Date(), declared);
    show(errors);
    // Dans une correction, les autres réponses sont déjà là : on revient au récapitulatif.
    if (Object.keys(errors).length === 0) setStep(revision ? SUMMARY : step + 1);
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
    const invalid = firstInvalidStep(values, hasPhoto, new Date(), declared);
    if (invalid) {
      open(stepIds.indexOf(invalid.step));
      show(invalid.errors);
      return;
    }

    const data = toSubmissionData(values, photo?.location ?? null);
    let send: () => Promise<SubmitResult>;
    if (revision) send = () => createApiReviser().revise(revision.id, { photo: photo?.blob ?? null, data });
    else if (photo) send = () => getPlantationSubmitter().submit({ clientId, photo: photo.blob, data });
    else return;

    running.current = true;
    setSending(true);
    setFailure(null);
    const result = await send();

    if (result.status === "failed") {
      running.current = false;
      setSending(false);
      setFailure(result);
      return;
    }
    // L'arbre est parti : son brouillon et son identifiant d'envoi ne serviront plus.
    store.clear();
    if (back) {
      // Le bouton reste bloqué jusqu'à ce que la fiche de l'arbre s'affiche, avec son nouvel état.
      router.replace({ ...back, query: { etat: "renvoye" } });
      return;
    }
    setSending(false);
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
  const previous = () => open(revision ? SUMMARY : step - 1);
  const navigation = { form, onBack: previous, onNext: next };

  return (
    <div className="flex flex-col gap-6">
      {/* Une correction ne se fait pas dans l'ordre : pas de numéro d'étape. */}
      {!revision && (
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
      )}

      {id === "photo" && (
        <PhotoStep
          photo={photo}
          kept={kept}
          onBack={revision ? previous : undefined}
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
      {id === "details" && <DetailsStep {...navigation} declared={declared} headingRef={heading} />}
      {id === "summary" && (hasPhoto || revision) && (
        <SummaryStep
          fields={fields}
          photo={photo}
          kept={kept}
          revision={revision && back ? { note: revision.note, back } : undefined}
          planterName={planter.name}
          sending={sending}
          failure={failure}
          onBack={revision ? undefined : previous}
          onPlant={plant}
          onEdit={(target) => open(stepIds.indexOf(target))}
          headingRef={heading}
        />
      )}
    </div>
  );
}
