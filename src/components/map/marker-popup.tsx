"use client";

import { ChevronLeft, ChevronRight, RotateCw, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { MediaFrame } from "@/components/ui/media-frame";
import { Skeleton } from "@/components/ui/skeleton";
import type { MapReferences } from "@/hooks/use-map-references";
import { useMapTree, type MapTreeState } from "@/hooks/use-map-tree";
import { Link } from "@/i18n/navigation";
import { placeLabel, treeLabel } from "@/lib/map/labels";
import type { MapTree } from "@/lib/map/types";
import { formatDate } from "@/lib/utils/format";

function Line({ term, value, profile }: { term: string; value: string; profile?: string | null }) {
  return (
    <div className="flex flex-col">
      <dt className="text-caption text-gray">{term}</dt>
      <dd className="text-body break-words whitespace-pre-line text-dark">
        {profile ? (
          <Link href={{ pathname: "/profil/[id]", params: { id: profile } }} prefetch={false}>
            {value}
          </Link>
        ) : (
          value
        )}
      </dd>
    </div>
  );
}

function Details({ tree, name, saver, references }: { tree: MapTree; name: string; saver: boolean; references: MapReferences }) {
  const t = useTranslations("map.tree");
  const locale = useLocale();

  return (
    <div className="flex flex-col gap-3">
      {/* En mode économie de données, la photo n'est pas demandée du tout. */}
      {!saver && tree.photo && <MediaFrame {...tree.photo} ratio="4/3" alt={t("photo", { name })} />}
      {/* Tout le texte saisi par le planteur passe par React, qui l'échappe. */}
      <dl className="flex flex-col gap-3">
        <Line term={t("planter")} value={tree.planter ?? t("anonymous")} profile={tree.planterId} />
        <Line term={t("place")} value={placeLabel(references.countries, tree.country, tree.city, locale)} />
        <Line term={t("date")} value={formatDate(tree.plantedOn, locale)} />
        {tree.message && <Line term={t("message")} value={tree.message} />}
      </dl>
    </div>
  );
}

function Body({ state, name, saver, references, retry }: { state: MapTreeState; name: string; saver: boolean; references: MapReferences; retry: () => void }) {
  const t = useTranslations("map");

  switch (state.status) {
    case "ready":
      return <Details tree={state.tree} name={name} saver={saver} references={references} />;
    case "gone":
      return <p className="text-body text-gray">{t("tree.gone")}</p>;
    case "error":
      return (
        <div className="flex flex-col gap-3">
          <p className="text-body text-error-text">{t("tree.error")}</p>
          <Button variant="secondary" icon={RotateCw} onClick={retry}>
            {t("error.retry")}
          </Button>
        </div>
      );
    case "loading":
      return (
        <div className="flex flex-col gap-3">
          <span className="sr-only">{t("tree.loading")}</span>
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-6 w-3/4" />
        </div>
      );
  }
}

type MarkerPopupProps = {
  /** Les arbres plantés à cet endroit, un au moins. */
  ids: readonly string[];
  saver: boolean;
  references: MapReferences;
  onClose: () => void;
};

/** La fiche d'un arbre, posée sur la carte. Elle n'est demandée au serveur qu'une fois ouverte. */
export function MarkerPopup({ ids, saver, references, onClose }: MarkerPopupProps) {
  const t = useTranslations("map.tree");
  const [index, setIndex] = useState(0);
  const { state, retry } = useMapTree(ids[index] ?? ids[0]!);
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useEffect(() => panel.current?.focus(), []);

  const name = state.status === "ready" ? treeLabel(references.trees, state.tree.treeType, state.tree.other, t("other")) : t("other");

  return (
    <div
      ref={panel}
      role="dialog"
      aria-labelledby={titleId}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
      }}
      data-map-popup
      className="absolute inset-x-2 bottom-2 z-20 flex max-h-[calc(100%-1rem)] flex-col gap-3 overflow-y-auto rounded-xl border border-border bg-surface p-4 shadow-modal outline-none md:inset-x-auto md:end-2 md:top-2 md:bottom-auto md:w-80"
    >
      <div className="flex items-start justify-between gap-2">
        <h3 id={titleId} className="pt-2 text-h3 break-words">
          {name}
        </h3>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("close")}
          className="inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-primary-soft"
        >
          <X aria-hidden className="size-6" />
        </button>
      </div>
      <div aria-live="polite">
        <Body state={state} name={name} saver={saver} references={references} retry={retry} />
      </div>
      {ids.length > 1 && (
        <div className="flex items-center justify-between gap-2">
          <Button variant="secondary" className="px-3" disabled={index === 0} onClick={() => setIndex(index - 1)} aria-label={t("previous")}>
            <ChevronLeft aria-hidden className="size-6 rtl:rotate-180" />
          </Button>
          <p className="text-caption text-gray" aria-live="polite">
            {t("position", { current: index + 1, total: ids.length })}
          </p>
          <Button variant="secondary" className="px-3" disabled={index === ids.length - 1} onClick={() => setIndex(index + 1)} aria-label={t("next")}>
            <ChevronRight aria-hidden className="size-6 rtl:rotate-180" />
          </Button>
        </div>
      )}
    </div>
  );
}
