"use client";

import { ArrowLeft, ArrowRight, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ComponentProps, ReactNode, Ref } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SpeakButton } from "@/components/ui/speak-button";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils/cn";

type StepScreenProps = {
  icon: LucideIcon;
  title: string;
  instruction: string;
  /** Ce que lit le bouton d'écoute. */
  speech: string;
  /** Posé sur le titre, qui reçoit le focus quand l'étape s'ouvre. */
  headingRef: Ref<HTMLHeadingElement>;
  children: ReactNode;
  /** Les grands boutons, sous la carte. */
  actions: ReactNode;
};

/** Gabarit d'une étape : un seul sujet, un grand pictogramme, une consigne qu'on peut écouter. */
export function StepScreen({ icon: Icon, title, instruction, speech, headingRef, children, actions }: StepScreenProps) {
  const t = useTranslations("plant");

  return (
    <div className="flex flex-col gap-6">
      <Card className="flex flex-col gap-6 p-4 md:p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <span className="flex size-20 items-center justify-center rounded-full bg-primary-soft text-primary">
            <Icon aria-hidden className="size-10" />
          </span>
          <h2 ref={headingRef} tabIndex={-1} className="text-h3 outline-none">
            {title}
          </h2>
          <p className="text-body text-gray">{instruction}</p>
          <SpeakButton text={speech} label={t("listen")} stopLabel={t("stopListening")} className="size-14" />
        </div>
        {children}
      </Card>
      <div className="grid grid-cols-2 gap-3">{actions}</div>
    </div>
  );
}

const large = "min-h-16 px-3";

type BackButtonProps = {
  /** Sans action, « Retour » quitte l'assistant : pour `href`, ou pour l'accueil. */
  onClick?: (() => void) | undefined;
  href?: ComponentProps<typeof Link>["href"] | undefined;
  disabled?: boolean;
  className?: string;
};

export function BackButton({ onClick, href = "/", disabled = false, className }: BackButtonProps) {
  const t = useTranslations("plant");
  const content = (
    <>
      <ArrowLeft aria-hidden className="size-6 shrink-0 rtl:rotate-180" />
      {t("back")}
    </>
  );

  if (!onClick) {
    return (
      <Link href={href} className={cn(buttonVariants({ variant: "secondary", size: "lg" }), large, className)}>
        {content}
      </Link>
    );
  }
  return (
    <Button variant="secondary" size="lg" className={cn(large, className)} onClick={onClick} disabled={disabled}>
      {content}
    </Button>
  );
}

export function NextButton({ onClick, disabled = false }: { onClick: () => void; disabled?: boolean }) {
  const t = useTranslations("plant");

  return (
    <Button size="lg" className={large} onClick={onClick} disabled={disabled}>
      {t("next")}
      <ArrowRight aria-hidden className="size-6 shrink-0 rtl:rotate-180" />
    </Button>
  );
}
