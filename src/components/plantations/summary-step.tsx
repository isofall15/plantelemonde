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
import type { PlantationFields } from "@/lib/offline/draft";
import type { PreparedPhoto } from "@/lib/offline/prepare-photo";
import type { SubmitFailure } from "@/lib/offline/submitter";
import { cn } from "@/lib/utils/cn";
import { formatDate } from "@/lib/utils/format";
import { stepForServerFields, type StepId } from "@/lib/validations/plantation-form";

import { BackButton, StepScreen } from "./step-screen";
import { useObjectUrl } from "./use-object-url";

type SummaryStepProps = {
  fields: PlantationFields;
  photo: PreparedPhoto;
  planterName: string;
  sending: boolean;
  failure: SubmitFailure | null;
  onBack: () => void;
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

function FailureNotice({ failure, onEdit }: { failure: SubmitFailure; onEdit: (step: StepId) => void }) {
  const t = useTranslations("plant");
  const locale = useLocale() as Locale;
  const { reason } = failure;

  return (
    <Alert variant="error" title={t(`failure.${reason}`)}>
      <div className="flex flex-col items-start gap-3">
        <span>{t(`failure.${reason}Help`, { max: plantationLimits.perDay })}</span>
        {reason === "unauthenticated" && (
          <Link
            href={{ pathname: "/connexion", query: { next: getPathname({ href: "/planter", locale }) } }}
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
  const url = useObjectUrl(photo.blob);
  const edit = (step: StepId) => () => onEdit(step);
  const country = fields.countryName || fields.countryCode;

  return (
    <StepScreen
      icon={Sprout}
      title={t("summary.title")}
      instruction={t("summary.instruction")}
      speech={t("summary.speech")}
      headingRef={headingRef}
      actions={
        <>
          <Button size="lg" icon={Sprout} loading={sending} onClick={onPlant} className="col-span-2 min-h-16">
            {t("summary.submit")}
          </Button>
          <BackButton onClick={onBack} disabled={sending} className="col-span-2" />
        </>
      }
    >
      {failure && <FailureNotice failure={failure} onEdit={onEdit} />}

      {url && (
        <MediaFrame src={url} alt={t("photo.alt")} ratio="4/3" width={photo.width} height={photo.height} priority />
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
