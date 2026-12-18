"use client";

import { useTranslations } from "next-intl";

import { useDataSaver } from "@/hooks/use-data-saver";

import { DataSaverToggle } from "./data-saver-toggle";

/** Le mode économie de données de tout le site : dans le menu et le pied de page. */
export function DataSaverSwitch() {
  const t = useTranslations("saver");
  const [enabled, setEnabled] = useDataSaver();
  return <DataSaverToggle label={t("label")} hint={t("hint")} enabled={enabled} onChange={setEnabled} />;
}
