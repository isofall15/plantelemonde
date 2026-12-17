"use client";

import { Globe, LocateFixed, MapPin, Search, Sprout, type LucideIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { countryBounds } from "@/constants/country-bounds";
import { useMapSearch } from "@/hooks/use-map-search";
import { currentPosition } from "@/lib/geolocation/browser-position";
import { placeLabel } from "@/lib/map/labels";
import type { MapTarget } from "@/lib/map/types";
import type { CountryOption } from "@/services/plantations/reference-lists";

/** Zoom auquel on arrive sur une ville ou sur la position du visiteur. */
const TOWN_ZOOM = 11;

type Choice = { key: string; label: string; target: MapTarget };

function Choices({ title, icon: Icon, choices, onPick }: { title: string; icon: LucideIcon; choices: Choice[]; onPick: (target: MapTarget) => void }) {
  const id = useId();
  if (choices.length === 0) return null;

  return (
    <section aria-labelledby={id} className="flex flex-col gap-1">
      <h3 id={id} className="text-caption text-gray">
        {title}
      </h3>
      <ul className="flex flex-col gap-1">
        {choices.map(({ key, label, target }) => (
          <li key={key}>
            <button
              type="button"
              onClick={() => onPick(target)}
              className="flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-md border border-border bg-surface p-2 text-start text-body transition-colors hover:bg-primary-soft"
            >
              <Icon aria-hidden className="size-5 shrink-0 text-primary" />
              <span className="min-w-0">{label}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

type MapSearchProps = {
  countries: readonly CountryOption[];
  onGo: (target: MapTarget) => void;
};

/** Chercher un pays, une ville ou un lieu, ou amener la carte sur sa propre position. */
export function MapSearch({ countries, onGo }: MapSearchProps) {
  const t = useTranslations("map.search");
  const locale = useLocale();
  const id = useId();
  const search = useMapSearch(countries, locale);
  const [locating, setLocating] = useState(false);
  const [problem, setProblem] = useState<"denied" | "unavailable" | null>(null);

  function pick(target: MapTarget) {
    search.type("");
    setProblem(null);
    onGo(target);
  }

  // La position n'est demandée qu'ici, après un appui sur le bouton.
  async function locate() {
    setLocating(true);
    setProblem(null);
    const position = await currentPosition();
    setLocating(false);
    if (position.ok) pick({ kind: "point", latitude: position.latitude, longitude: position.longitude, zoom: TOWN_ZOOM });
    else setProblem(position.reason === "denied" ? "denied" : "unavailable");
  }

  const places = search.places;
  return (
    <div className="flex flex-col gap-3" data-map-search>
      <form
        role="search"
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          search.submit();
        }}
      >
        <Label htmlFor={id}>{t("label")}</Label>
        <div className="flex gap-2">
          <Input
            id={id}
            type="search"
            value={search.query}
            onChange={(event) => search.type(event.target.value)}
            maxLength={120}
            autoComplete="off"
            enterKeyHint="search"
            className="min-w-0"
          />
          <Button type="submit" loading={places.status === "searching"} className="px-4" aria-label={t("submit")}>
            {places.status !== "searching" && <Search aria-hidden className="size-6" />}
          </Button>
        </div>
      </form>

      <Choices
        title={t("countries")}
        icon={Globe}
        onPick={pick}
        choices={search.countries.flatMap(({ code, name }) => {
          const box = countryBounds[code];
          return box ? [{ key: code, label: name, target: { kind: "box", box } }] : [];
        })}
      />
      <Choices
        title={t("cities")}
        icon={Sprout}
        onPick={pick}
        choices={search.cities.map(([city, country, longitude, latitude]) => ({
          key: `${city}|${country}`,
          label: placeLabel(countries, country, city, locale),
          target: { kind: "point", latitude, longitude, zoom: TOWN_ZOOM },
        }))}
      />
      {places.status === "found" && places.places.length > 0 && (
        <>
          <Choices
            title={t("places")}
            icon={MapPin}
            onPick={pick}
            choices={places.places.map(({ name, box }) => ({ key: `${name}|${box.join()}`, label: name, target: { kind: "box", box } }))}
          />
          <p className="text-caption text-gray">{t("credit")}</p>
        </>
      )}

      <div aria-live="polite" className="empty:-mt-3">
        {places.status === "found" && places.places.length === 0 && <p className="text-body text-gray">{t("none")}</p>}
        {places.status === "error" && <p className="text-body text-error-text">{t("error")}</p>}
        {problem && <p className="text-body text-error-text">{t(problem)}</p>}
      </div>

      <Button variant="secondary" icon={LocateFixed} loading={locating} onClick={() => void locate()}>
        {t("locate")}
      </Button>
    </div>
  );
}
