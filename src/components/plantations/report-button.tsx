"use client";

import { Flag } from "lucide-react";
import { lazy, Suspense, useState } from "react";

import type { ReportTarget } from "@/constants/social";

import { LoginInvite } from "./login-invite";

// La fenêtre et sa bibliothèque ne sont téléchargées que si quelqu'un veut signaler.
const ReportDialog = lazy(() => import("./report-dialog").then((module) => ({ default: module.ReportDialog })));

type ReportButtonProps = {
  target: ReportTarget;
  targetId: string;
  /** L'arbre affiché : un visiteur y revient après s'être connecté. */
  plantationId: string;
  label: string;
  signedIn: boolean | null;
};

export function ReportButton({ target, targetId, plantationId, label, signedIn }: ReportButtonProps) {
  const [asked, setAsked] = useState(false);

  return (
    <>
      <button
        type="button"
        disabled={signedIn === null}
        onClick={() => setAsked(true)}
        data-report={target}
        className="inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-md px-2 text-button text-gray hover:bg-primary-soft hover:text-dark"
      >
        <Flag aria-hidden className="size-5 shrink-0" />
        {label}
      </button>
      {asked && signedIn && (
        <Suspense fallback={null}>
          <ReportDialog target={target} targetId={targetId} onClose={() => setAsked(false)} />
        </Suspense>
      )}
      {asked && signedIn === false && (
        <div className="basis-full">
          <LoginInvite plantationId={plantationId} />
        </div>
      )}
    </>
  );
}
