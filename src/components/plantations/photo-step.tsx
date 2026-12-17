"use client";

import { Camera, Images } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState, type ChangeEvent, type Ref } from "react";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { IconLabel } from "@/components/ui/icon-label";
import { MediaFrame } from "@/components/ui/media-frame";
import { Spinner } from "@/components/ui/spinner";
import { preparePhoto, type PreparedPhoto } from "@/lib/offline/prepare-photo";
import { formatBytes } from "@/lib/utils/format";
import type { StoredPhoto } from "@/lib/offline/draft";
import type { FormErrorKey } from "@/lib/validations/plantation-form";

import { BackButton, NextButton, StepScreen } from "./step-screen";
import { useObjectUrl } from "./use-object-url";

type PhotoStepProps = {
  photo: PreparedPhoto | null;
  /** La photo déjà déclarée d'un arbre qu'on corrige, gardée tant qu'aucune autre n'est prise. */
  kept?: StoredPhoto | null;
  error: FormErrorKey | null;
  /** Sans action, « Retour » quitte l'assistant. */
  onBack?: (() => void) | undefined;
  onPhoto: (photo: PreparedPhoto) => void;
  onError: (error: FormErrorKey | null) => void;
  onNext: () => void;
  headingRef: Ref<HTMLHeadingElement>;
};

const choice = "min-h-28 px-2 py-3";

export function PhotoStep({ photo, kept = null, error, onBack, onPhoto, onError, onNext, headingRef }: PhotoStepProps) {
  const t = useTranslations("plant");
  const locale = useLocale();
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [preparing, setPreparing] = useState(false);
  const url = useObjectUrl(photo?.blob ?? null);

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Vidé, pour que choisir deux fois le même fichier relance bien la préparation.
    event.target.value = "";
    if (!file) return;

    setPreparing(true);
    onError(null);
    const result = await preparePhoto(file);
    setPreparing(false);
    if (result.ok) onPhoto(result.photo);
    else onError(result.reason === "tooHeavy" ? "photoTooHeavy" : "photoUnreadable");
  }

  return (
    <StepScreen
      icon={Camera}
      title={t("photo.title")}
      instruction={t("photo.instruction")}
      speech={t("photo.speech")}
      headingRef={headingRef}
      actions={
        <>
          <BackButton onClick={onBack} />
          <NextButton onClick={onNext} disabled={preparing} />
        </>
      }
    >
      {preparing ? (
        <div className="flex flex-col items-center gap-3 py-6 text-center">
          <Spinner label={t("photo.preparing")} />
          <p aria-hidden className="text-body text-gray">
            {t("photo.preparing")}
          </p>
        </div>
      ) : !photo && kept ? (
        <MediaFrame src={kept.url} alt={t("photo.alt")} ratio="4/3" width={kept.width} height={kept.height} priority />
      ) : (
        photo &&
        url && (
          <figure className="flex flex-col gap-2">
            <MediaFrame src={url} alt={t("photo.alt")} ratio="4/3" width={photo.width} height={photo.height} priority />
            <figcaption className="text-center text-caption text-gray">
              {t("photo.weight", {
                before: formatBytes(photo.originalBytes, locale),
                after: formatBytes(photo.blob.size, locale),
              })}
            </figcaption>
          </figure>
        )
      )}

      {error && <Alert variant="error" title={t(`errors.${error}`)} />}

      <div className="grid grid-cols-2 gap-3">
        <Button
          variant={photo || kept ? "secondary" : "primary"}
          className={choice}
          disabled={preparing}
          onClick={() => camera.current?.click()}
        >
          <IconLabel icon={Camera} label={t("photo.take")} size={40} />
        </Button>
        <Button variant="secondary" className={choice} disabled={preparing} onClick={() => gallery.current?.click()}>
          <IconLabel icon={Images} label={t("photo.choose")} size={40} />
        </Button>
      </div>
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={onFile} />
      <input ref={gallery} type="file" accept="image/*" hidden onChange={onFile} />
    </StepScreen>
  );
}
