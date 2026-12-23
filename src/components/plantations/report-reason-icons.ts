import { Angry, CircleEllipsis, Megaphone, TriangleAlert, VenetianMask, type LucideIcon } from "lucide-react";

import type { ReportReason } from "@/constants/social";

/** Le dessin de chaque motif : le même pour qui signale et pour la modération. */
export const reportReasonIcons: Record<ReportReason, LucideIcon> = {
  spam: Megaphone,
  insult: Angry,
  fake: VenetianMask,
  shocking: TriangleAlert,
  other: CircleEllipsis,
};
