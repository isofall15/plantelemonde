import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";

/** Icône associée à chaque type de message, commune à Alert et Toast. */
export const feedbackIcons = {
  info: { icon: Info, color: "text-primary" },
  success: { icon: CircleCheck, color: "text-success-text" },
  warning: { icon: TriangleAlert, color: "text-dark" },
  error: { icon: CircleAlert, color: "text-error-text" },
} as const;

export type FeedbackVariant = keyof typeof feedbackIcons;
