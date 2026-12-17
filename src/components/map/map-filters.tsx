"use client";

import { ChevronDown, SlidersHorizontal, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { continentCodes } from "@/constants/map";
import type { MapReferences } from "@/hooks/use-map-references";
import { activeFilters, noFilters, withContinent, type MapFilterValues } from "@/lib/map/filters";

type MapFiltersProps = {
  value: MapFilterValues;
  onChange: (value: MapFilterValues) => void;
  references: MapReferences;
};

/** Les filtres de la carte : continent, pays, type d'arbre, plantations récentes. */
export function MapFilters({ value, onChange, references }: MapFiltersProps) {
  const t = useTranslations("map.filters");
  const id = useId();
  const active = activeFilters(value);
  const countries = references.countries.filter((country) => !value.continent || country.continent === value.continent);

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
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-continent`}>{t("continent")}</Label>
          <Select
            id={`${id}-continent`}
            value={value.continent ?? ""}
            onChange={(event) => onChange(withContinent(value, event.target.value || null, references.countries))}
          >
            <option value="">{t("anyContinent")}</option>
            {continentCodes
              .filter((code) => references.continents[code] || code === value.continent)
              .map((code) => (
                <option key={code} value={code}>
                  {references.continents[code] ?? code}
                </option>
              ))}
          </Select>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-country`}>{t("country")}</Label>
          <Select
            id={`${id}-country`}
            value={value.country ?? ""}
            onChange={(event) => onChange({ ...value, country: event.target.value || null })}
          >
            <option value="">{t("anyCountry")}</option>
            {/* Le pays venu d'un lien partagé est proposé même avant l'arrivée de la liste. */}
            {value.country && !countries.some(({ code }) => code === value.country) && (
              <option value={value.country}>{value.country}</option>
            )}
            {countries.map(({ code, name }) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-tree`}>{t("tree")}</Label>
          <Select
            id={`${id}-tree`}
            value={value.tree ?? ""}
            onChange={(event) => onChange({ ...value, tree: Number(event.target.value) || null })}
          >
            <option value="">{t("anyTree")}</option>
            {value.tree !== null && !references.trees.some(({ id: tree }) => tree === value.tree) && (
              <option value={value.tree}>{value.tree}</option>
            )}
            {references.trees.map(({ id: tree, name }) => (
              <option key={tree} value={tree}>
                {name}
              </option>
            ))}
          </Select>
        </div>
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
