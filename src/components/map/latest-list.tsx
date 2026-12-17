"use client";

import { TreePine } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId } from "react";

import type { MapReferences } from "@/hooks/use-map-references";
import { placeAndDate, placeLabel, treeLabel } from "@/lib/map/labels";
import type { LatestTree } from "@/lib/map/types";

type LatestListProps = {
  items: readonly LatestTree[];
  references: MapReferences;
  onOpen: (ids: readonly string[]) => void;
};

/** L'alternative textuelle de la carte : les dernières plantations de la zone, au clavier comme au doigt. */
export function LatestList({ items, references, onOpen }: LatestListProps) {
  const t = useTranslations("map");
  const locale = useLocale();
  const id = useId();

  return (
    <section aria-labelledby={id} className="flex flex-col gap-3" data-map-latest>
      <h2 id={id} className="text-h3">
        {t("latest.title")}
      </h2>
      {items.length === 0 ? (
        <p className="text-body text-gray">{t("latest.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map(([tree, type, other, country, city, plantedOn]) => (
            <li key={tree}>
              <button
                type="button"
                onClick={() => onOpen([tree])}
                className="flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-lg border border-border bg-surface p-3 text-start transition-colors hover:bg-primary-soft"
              >
                <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                  <TreePine className="size-6" />
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="text-button text-dark">{treeLabel(references.trees, type, other, t("tree.other"))}</span>
                  <span className="text-caption text-gray">
                    {placeAndDate(placeLabel(references.countries, country, city, locale), plantedOn, locale)}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
