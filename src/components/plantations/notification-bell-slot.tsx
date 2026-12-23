"use client";

import { lazy, Suspense } from "react";

import { useAccount } from "@/components/auth/use-account";

import type { BellLabels } from "./notification-bell";

// Un visiteur ne télécharge rien : la cloche n'arrive que pour une personne connectée. `lazy` de
// React, déjà dans le socle : `next/dynamic` ajouterait son propre code à toutes les pages.
const NotificationBell = lazy(() => import("./notification-bell").then((module) => ({ default: module.NotificationBell })));

export function NotificationBellSlot({ labels }: { labels: BellLabels }) {
  const account = useAccount();
  if (!account) return null;
  return (
    <Suspense fallback={null}>
      <NotificationBell labels={labels} />
    </Suspense>
  );
}
