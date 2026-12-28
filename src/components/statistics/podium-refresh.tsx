"use client";

import { useRouter } from "next/navigation";

import { usePolledData } from "@/hooks/use-polled-data";
import { isPodium, podiumSignature } from "@/lib/statistics/podium";

/** Relit le classement chaque minute, et ne redessine la page que s'il a changé. N'affiche rien. */
export function PodiumRefresh({ signature }: { signature: string }) {
  const router = useRouter();
  usePolledData("/api/statistics/podium", (data) => {
    if (isPodium(data) && podiumSignature(data) !== signature) router.refresh();
  });
  return null;
}
