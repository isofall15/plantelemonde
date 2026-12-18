"use client";

import { ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { useTranslations } from "next-intl";

import { ReferenceFields } from "@/components/filters/reference-fields";
import { Button } from "@/components/ui/button";
import type { MapReferences } from "@/hooks/use-map-references";
import { activeFilters, noFilters, type MapFilterValues } from "@/lib/map/filters";

type MapFiltersProps = {
  value: MapFilterValues;
  onChange: (value: MapFilterValues) => void;
  references: MapReferences;
};

/** Les filtres de la carte : continent, pays, type d'arbre, plantations récentes. */
export function MapFilters({ value, onChange, references }: MapFiltersProps) {
  const t = useTranslations("map.filters");
  const active = activeFilters(value);

  return (
    <details className="group rounded-lg border border-border bg-surface" data-map-filters>
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-lg p-3 [&::-webkit-details-marker]:hidden">
        <SlidersHorizontal aria-hidden className="size-6 shrink-0 text-primary" />
        <span className="text-button">{t("title")}</span>
        {active > 0 && (
          <span className="rounded-full bg-accent-soft px-3 py-1 text-caption text-dark">{t("active", { count: active })}</span>
        )}
        <ChevronDown aria-hidden className="ms-auto size-6 shrink-0 text-primary transition-transform group-open:rotate-180" />
      </summary>
      <div className="flex flex-col gap-4 p-3 pt-1">
        <ReferenceFields
          value={value}
          onChange={onChange}
          references={references}
          labels={{
            continent: t("continent"),
            anyContinent: t("anyContinent"),
            country: t("country"),
            anyCountry: t("anyCountry"),
            tree: t("tree"),
            anyTree: t("anyTree"),
          }}
        />
        <label className="flex min-h-12 cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            checked={value.recent}
            onChange={(event) => onChange({ ...value, recent: event.target.checked })}
            className="size-6 shrink-0 cursor-pointer accent-primary"
          />
          <span className="text-body">{t("recent")}</span>
        </label>
        {active > 0 && (
          <Button variant="ghost" icon={X} onClick={() => onChange(noFilters)}>
            {t("reset")}
          </Button>
        )}
      </div>
    </details>
  );
}
