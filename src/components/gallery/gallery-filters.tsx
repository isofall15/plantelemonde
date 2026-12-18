"use client";

import { ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId } from "react";

import { ReferenceFields } from "@/components/filters/reference-fields";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { MapReferences } from "@/hooks/use-map-references";
import { activeFilters, noFilters, type GalleryFilterValues } from "@/lib/gallery/filters";

type GalleryFiltersProps = {
  value: GalleryFilterValues;
  onChange: (value: GalleryFilterValues) => void;
  references: MapReferences;
  /** Appelé à la première ouverture du panneau : les listes ne sont demandées qu'à ce moment. */
  onOpen: () => void;
};

/** Les filtres de la galerie : continent, pays, espèce et ordre. Repliés par défaut, sur mobile surtout. */
export function GalleryFilters({ value, onChange, references, onOpen }: GalleryFiltersProps) {
  const t = useTranslations("gallery.filters");
  const id = useId();
  const active = activeFilters(value);

  return (
    <details
      className="group rounded-lg border border-border bg-surface"
      onToggle={(event) => event.currentTarget.open && onOpen()}
      data-gallery-filters
    >
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-lg p-3 [&::-webkit-details-marker]:hidden">
        <SlidersHorizontal aria-hidden className="size-6 shrink-0 text-primary" />
        <span className="text-button">{t("title")}</span>
        {active > 0 && (
          <span className="rounded-full bg-accent-soft px-3 py-1 text-caption text-dark">
            {t("active", { count: active })}
          </span>
        )}
        <ChevronDown aria-hidden className="ms-auto size-6 shrink-0 text-primary transition-transform group-open:rotate-180" />
      </summary>
      <div className="grid gap-4 p-3 pt-1 md:grid-cols-2 lg:grid-cols-4">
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
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-sort`}>{t("sort")}</Label>
          <Select
            id={`${id}-sort`}
            value={value.sort}
            onChange={(event) => onChange({ ...value, sort: event.target.value === "old" ? "old" : "new" })}
          >
            <option value="new">{t("newest")}</option>
            <option value="old">{t("oldest")}</option>
          </Select>
        </div>
        {active > 0 && (
          <div className="md:col-span-2 lg:col-span-4">
            <Button variant="ghost" icon={X} onClick={() => onChange(noFilters)}>
              {t("reset")}
            </Button>
          </div>
        )}
      </div>
    </details>
  );
}
