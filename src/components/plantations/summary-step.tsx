"use client";

import {
  CalendarDays,
  Camera,
  Globe,
  LogIn,
  MapPin,
  MessageSquareText,
  Pencil,
  Sprout,
  TreeDeciduous,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode, Ref } from "react";

import { Alert } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { MediaFrame } from "@/components/ui/media-frame";
import { plantationLimits } from "@/constants/limits";
import type { Locale } from "@/i18n/locales";
import { getPathname, Link } from "@/i18n/navigation";
import type { PlantationFields, StoredPhoto } from "@/lib/offline/draft";
import type { PreparedPhoto } from "@/lib/offline/prepare-photo";
import type { SubmitFailure } from "@/lib/offline/submitter";
import { cn } from "@/lib/utils/cn";
import { formatDate } from "@/lib/utils/format";
import { stepForServerFields, type StepId } from "@/lib/validations/plantation-form";

import { BackButton, StepScreen } from "./step-screen";
import { useObjectUrl } from "./use-object-url";

/** Où revenir en quittant le récapitulatif, ou après s'être reconnecté. */
type ReturnHref = "/planter" | { pathname: "/dashboard/plantations/[id]"; params: { id: string } };

type SummaryStepProps = {
  fields: PlantationFields;
  photo: PreparedPhoto | null;
  /** Montrée à la place de `photo` quand on corrige un arbre sans changer sa photo. */
  kept?: StoredPhoto | null;
  /** Présent quand on corrige un arbre déjà déclaré. */
  revision?: { note: string | null; back: ReturnHref } | undefined;
  planterName: string;
  sending: boolean;
  failure: SubmitFailure | null;
  onBack?: (() => void) | undefined;
  onPlant: () => void;
  onEdit: (step: StepId) => void;
  headingRef: Ref<HTMLHeadingElement>;
};

type RowProps = {
  icon: LucideIcon;
  label: string;
  children: ReactNode;
  /** Absent : l'information ne se change pas. */
  onEdit?: (() => void) | undefined;
  disabled: boolean;
};

function Row({ icon: Icon, label, children, onEdit, disabled }: RowProps) {
  const t = useTranslations("plant");

  return (
    <li className="flex items-center gap-3 py-3">
      <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
        <Icon aria-hidden className="size-6" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-caption text-gray">{label}</span>
        <span className="text-body break-words text-dark">{children}</span>
      </div>
      {onEdit && (
        <Button
          variant="ghost"
          className="size-12 shrink-0 p-0"
          aria-label={t("summary.edit", { item: label })}
          onClick={onEdit}
          disabled={disabled}
        >
          <Pencil aria-hidden className="size-6" />
        </Button>
      )}
    </li>
  );
}

type FailureNoticeProps = {
  failure: SubmitFailure;
  onEdit: (step: StepId) => void;
  back: ReturnHref;
};

function FailureNotice({ failure, onEdit, back }: FailureNoticeProps) {
  const t = useTranslations("plant");
  const locale = useLocale() as Locale;
  const { reason } = failure;

  return (
    <Alert variant="error" title={t(`failure.${reason}`)}>
      <div className="flex flex-col items-start gap-3">
        <span>{t(`failure.${reason}Help`, { max: plantationLimits.perDay })}</span>
        {reason === "unauthenticated" && (
          <Link
            href={{ pathname: "/connexion", query: { next: getPathname({ href: back, locale }) } }}
            className={cn(buttonVariants({ variant: "secondary" }), "px-4")}
          >
            <LogIn aria-hidden className="size-5 shrink-0" />
            {t("failure.logIn")}
          </Link>
        )}
        {reason === "photo" && (
          <Button variant="secondary" icon={Camera} className="px-4" onClick={() => onEdit("photo")}>
            {t("failure.changePhoto")}
          </Button>
        )}
        {reason === "invalid" && (
          <Button
            variant="secondary"
            icon={Pencil}
            className="px-4"
            onClick={() => onEdit(stepForServerFields(failure.fields))}
          >
            {t("failure.fix")}
          </Button>
        )}
      </div>
    </Alert>
  );
}

export function SummaryStep({
  fields,
  photo,
  kept = null,
  revision,
  planterName,
  sending,
  failure,
  onBack,
  onPlant,
  onEdit,
  headingRef,
}: SummaryStepProps) {
  const t = useTranslations("plant");
  const locale = useLocale();
  const url = useObjectUrl(photo?.blob ?? null);
  const image = photo ? url && { url, width: photo.width, height: photo.height } : kept;
  const edit = (step: StepId) => () => onEdit(step);
  const country = fields.countryName || fields.countryCode;

  return (
    <StepScreen
      icon={Sprout}
      title={revision ? t("revise.title") : t("summary.title")}
      instruction={revision ? t("revise.instruction") : t("summary.instruction")}
      speech={revision ? [t("revise.speech"), revision.note].filter(Boolean).join(" ") : t("summary.speech")}
      headingRef={headingRef}
      actions={
        <>
          <Button size="lg" icon={Sprout} loading={sending} onClick={onPlant} className="col-span-2 min-h-16">
            {revision ? t("revise.submit") : t("summary.submit")}
          </Button>
          <BackButton onClick={onBack} href={revision?.back} disabled={sending} className="col-span-2" />
        </>
      }
    >
      {revision?.note && (
        <Alert variant="warning" title={t("revise.note")}>
          <span className="whitespace-pre-line">{revision.note}</span>
        </Alert>
      )}

      {failure && <FailureNotice failure={failure} onEdit={onEdit} back={revision?.back ?? "/planter"} />}

      {image && (
        <MediaFrame src={image.url} alt={t("photo.alt")} ratio="4/3" width={image.width} height={image.height} priority />
      )}

      <ul className="flex flex-col divide-y divide-border">
        <Row icon={Camera} label={t("summary.photo")} onEdit={edit("photo")} disabled={sending}>
          {t("photo.alt")}
        </Row>
        <Row icon={MapPin} label={t("summary.position")} onEdit={edit("position")} disabled={sending}>
          <span dir="ltr" className="inline-block">
            {fields.latitude} / {fields.longitude}
          </span>
          {fields.locationSource === "gps" && fields.accuracy !== null && (
            <span className="block text-caption text-gray">{t("summary.accuracy", { meters: fields.accuracy })}</span>
          )}
        </Row>
        <Row icon={TreeDeciduous} label={t("summary.tree")} onEdit={edit("tree")} disabled={sending}>
          {fields.treeIsOther ? fields.otherTreeLabel : fields.treeName}
        </Row>
        <Row icon={Globe} label={t("summary.place")} onEdit={edit("place")} disabled={sending}>
          {fields.city.trim() && <span className="block">{fields.city}</span>}
          <span className="block">{country}</span>
          {fields.continentName && <span className="block text-caption text-gray">{fields.continentName}</span>}
        </Row>
        <Row icon={CalendarDays} label={t("summary.date")} onEdit={edit("details")} disabled={sending}>
          {formatDate(fields.plantedOn, locale)}
        </Row>
        {fields.message.trim() && (
          <Row icon={MessageSquareText} label={t("summary.message")} onEdit={edit("details")} disabled={sending}>
            {fields.message}
          </Row>
        )}
        {planterName && (
          <Row icon={UserRound} label={t("summary.planter")} disabled={sending}>
            {planterName}
          </Row>
        )}
      </ul>
    </StepScreen>
  );
}
