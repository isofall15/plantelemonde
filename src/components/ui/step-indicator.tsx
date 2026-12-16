import { Check, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils/cn";

type Step = {
  label: string;
  icon: LucideIcon;
};

type StepIndicatorProps = {
  steps: readonly Step[];
  /** Index de l'étape en cours, à partir de 0. */
  current: number;
  /** Nom accessible de la liste d'étapes. */
  label: string;
  /** Annoncé aux lecteurs d'écran après le libellé d'une étape terminée. */
  completedLabel: string;
  /**
   * Pour un parcours de plus de quatre étapes : sur téléphone, pastilles plus petites et libellés
   * réservés aux lecteurs d'écran. Le nom de l'étape en cours est alors à afficher à côté.
   */
  compact?: boolean;
};

const markers = {
  completed: "border-primary bg-primary text-surface",
  current: "border-primary bg-primary-soft text-primary outline-2 outline-primary",
  upcoming: "border-border bg-surface text-gray",
} as const;

function stateOf(index: number, current: number): keyof typeof markers {
  if (index < current) return "completed";
  return index === current ? "current" : "upcoming";
}

export function StepIndicator({ steps, current, label, completedLabel, compact = false }: StepIndicatorProps) {
  return (
    <ol aria-label={label} className={cn("flex items-start", compact ? "gap-1 md:gap-2" : "gap-2")}>
      {steps.map((step, index) => {
        const state = stateOf(index, current);
        const Icon = state === "completed" ? Check : step.icon;

        return (
          <li
            key={step.label}
            aria-current={state === "current" ? "step" : undefined}
            data-state={state}
            className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center"
          >
            <span
              className={cn(
                "flex items-center justify-center rounded-full border",
                compact ? "size-10 md:size-12" : "size-12",
                markers[state],
              )}
            >
              <Icon aria-hidden className="size-6" />
            </span>
            <span
              className={cn(
                "text-caption break-words hyphens-auto",
                compact && "max-md:sr-only",
                state === "current" ? "font-semibold text-dark" : "text-gray",
              )}
            >
              {step.label}
              {state === "completed" && <span className="sr-only"> ({completedLabel})</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
