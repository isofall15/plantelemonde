import { ArrowLeft, CalendarDays, MapPin, MessageSquareText, PencilLine, TreeDeciduous, type LucideIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { ClientMessages } from "@/components/layout/client-messages";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { MediaFrame } from "@/components/ui/media-frame";
import { SpeakButton } from "@/components/ui/speak-button";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils/cn";
import { formatDate } from "@/lib/utils/format";
import type { PlantationDetails } from "@/services/dashboard/plantations";

import { DashboardShell } from "./dashboard-shell";
import { DeleteTree } from "./delete-tree";
import { placeOf } from "./plantation-card";
import { StatusBadge } from "./status";

/** Ce que la personne doit comprendre de l'état de son arbre : un titre, puis une phrase. */
function useStateNotice({ status, moderationNote }: PlantationDetails) {
  const t = useTranslations("dashboard.tree");

  switch (status) {
    case "pending":
      return { variant: "info", title: t("pendingTitle"), text: t("pendingText") } as const;
    case "approved":
      return { variant: "success", title: t("approvedTitle"), text: t("approvedText") } as const;
    case "rejected":
      return { variant: "error", title: t("rejectedTitle"), text: moderationNote } as const;
    case "correction":
      return { variant: "warning", title: t("correctionTitle"), text: moderationNote } as const;
    case "flagged":
      return { variant: "info", title: t("flaggedTitle"), text: moderationNote ?? t("flaggedText") } as const;
  }
}

function Fact({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <li className="flex items-center gap-3 py-3">
      <span aria-hidden className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
        <Icon className="size-6" />
      </span>
      <div className="flex min-w-0 flex-col">
        <span className="text-caption text-gray">{label}</span>
        <span className="text-body break-words whitespace-pre-line text-dark">{children}</span>
      </div>
    </li>
  );
}

type TreeScreenProps = {
  plantation: PlantationDetails;
  /** L'arbre vient d'être corrigé et renvoyé. */
  resent: boolean;
};

/** La fiche d'un arbre de la personne connectée. */
export function TreeScreen({ plantation, resent }: TreeScreenProps) {
  const t = useTranslations("dashboard");
  const locale = useLocale();
  const notice = useStateNotice(plantation);
  const { photo } = plantation;

  return (
    <DashboardShell current="trees" title={plantation.tree}>
      <Link
        href="/dashboard/plantations"
        prefetch={false}
        className={cn(buttonVariants({ variant: "ghost" }), "self-start px-3")}
      >
        <ArrowLeft aria-hidden className="size-5 shrink-0 rtl:rotate-180" />
        {t("tree.back")}
      </Link>

      {resent && <Alert variant="success" title={t("tree.resent")} />}

      <div className="flex items-center justify-between gap-3">
        <StatusBadge status={plantation.status} />
        <SpeakButton
          text={[plantation.tree, notice.title, notice.text].filter(Boolean).join(". ")}
          label={t("listen")}
          stopLabel={t("stopListening")}
          className="size-14"
        />
      </div>

      <Alert variant={notice.variant} title={notice.title}>
        {notice.text && <span className="whitespace-pre-line">{notice.text}</span>}
      </Alert>

      {photo ? (
        <MediaFrame
          src={photo.mediumUrl}
          variants={[
            { src: photo.thumbnailUrl, width: 480 },
            { src: photo.mediumUrl, width: 960 },
          ]}
          sizes="(min-width: 768px) 42rem, 90vw"
          alt={t("trees.photoAlt", { tree: plantation.tree })}
          ratio="4/3"
          width={photo.width}
          height={photo.height}
          priority
        />
      ) : (
        <span aria-hidden className="flex aspect-4/3 w-full items-center justify-center rounded-lg border border-border bg-primary-soft text-primary">
          <TreeDeciduous className="size-24" />
        </span>
      )}

      <Card className="px-4 py-2">
        <ul className="flex flex-col divide-y divide-border">
          <Fact icon={CalendarDays} label={t("tree.date")}>
            {formatDate(plantation.plantedOn, locale)}
          </Fact>
          <Fact icon={MapPin} label={t("tree.place")}>
            {placeOf(plantation)}
          </Fact>
          {plantation.message && (
            <Fact icon={MessageSquareText} label={t("tree.message")}>
              {plantation.message}
            </Fact>
          )}
        </ul>
      </Card>

      {(plantation.canRevise || plantation.canDelete) && (
        <div className="flex flex-col gap-3">
          {plantation.canRevise && (
            <Link
              href={{ pathname: "/dashboard/plantations/[id]/corriger", params: { id: plantation.id } }}
              prefetch={false}
              className={cn(buttonVariants({ size: "lg" }), "min-h-16 px-4")}
            >
              <PencilLine aria-hidden className="size-6 shrink-0" />
              {t("tree.revise")}
            </Link>
          )}
          {plantation.canDelete && (
            <ClientMessages namespaces={["dashboard"]}>
              <DeleteTree id={plantation.id} />
            </ClientMessages>
          )}
        </div>
      )}
    </DashboardShell>
  );
}
