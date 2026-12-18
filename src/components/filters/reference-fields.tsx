import { useId } from "react";

import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { continentCodes } from "@/constants/map";
import type { MapReferences } from "@/hooks/use-map-references";
import { withContinent } from "@/lib/map/filters";

/** Ce que les trois listes déroulantes choisissent ; le reste des filtres passe tel quel. */
export type ReferenceSelection = {
  continent: string | null;
  country: string | null;
  tree: number | null;
};

export type ReferenceLabels = {
  continent: string;
  anyContinent: string;
  country: string;
  anyCountry: string;
  tree: string;
  anyTree: string;
};

type ReferenceFieldsProps<T extends ReferenceSelection> = {
  value: T;
  onChange: (value: T) => void;
  references: MapReferences;
  labels: ReferenceLabels;
};

/**
 * Continent, pays et type d'arbre : les trois listes que la carte et la galerie proposent. Le pays
 * choisi est gardé quand on change de continent, seulement s'il en fait partie.
 */
export function ReferenceFields<T extends ReferenceSelection>({
  value,
  onChange,
  references,
  labels,
}: ReferenceFieldsProps<T>) {
  const id = useId();
  const countries = references.countries.filter((country) => !value.continent || country.continent === value.continent);

  return (
    <>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${id}-continent`}>{labels.continent}</Label>
        <Select
          id={`${id}-continent`}
          value={value.continent ?? ""}
          onChange={(event) => onChange(withContinent(value, event.target.value || null, references.countries))}
        >
          <option value="">{labels.anyContinent}</option>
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
        <Label htmlFor={`${id}-country`}>{labels.country}</Label>
        <Select
          id={`${id}-country`}
          value={value.country ?? ""}
          onChange={(event) => onChange({ ...value, country: event.target.value || null })}
        >
          <option value="">{labels.anyCountry}</option>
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
        <Label htmlFor={`${id}-tree`}>{labels.tree}</Label>
        <Select
          id={`${id}-tree`}
          value={value.tree ?? ""}
          onChange={(event) => onChange({ ...value, tree: Number(event.target.value) || null })}
        >
          <option value="">{labels.anyTree}</option>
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
    </>
  );
}
