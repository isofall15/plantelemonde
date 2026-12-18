"use client";

import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cleanSearch, isSearchable, type GalleryFilterValues } from "@/lib/gallery/filters";
import { galleryLimits } from "@/constants/gallery";

type GallerySearchProps = {
  value: GalleryFilterValues;
  onChange: (value: GalleryFilterValues) => void;
};

/**
 * Chercher une espèce, un pays ou une ville. La recherche part à la validation, pas à chaque
 * lettre : sur une connexion lente, une requête par frappe ne ferait que ralentir.
 */
export function GallerySearch({ value, onChange }: GallerySearchProps) {
  const t = useTranslations("gallery.search");
  const id = useId();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = cleanSearch(String(new FormData(event.currentTarget).get("q") ?? ""));
    // Un champ vidé efface la recherche ; une saisie d'une seule lettre n'en lance pas.
    if (text === "" || isSearchable(text)) onChange({ ...value, q: text });
  }

  return (
    <form role="search" onSubmit={submit} className="flex flex-col gap-2" data-gallery-search>
      <Label htmlFor={id}>{t("label")}</Label>
      <div className="flex gap-2">
        {/* La clé remet le champ à jour quand les filtres sont effacés ailleurs. */}
        <Input
          key={value.q}
          id={id}
          name="q"
          type="search"
          defaultValue={value.q}
          maxLength={galleryLimits.searchMax}
          autoComplete="off"
          enterKeyHint="search"
          placeholder={t("placeholder")}
          className="min-w-0"
        />
        <Button type="submit" className="px-4" aria-label={t("submit")}>
          <Search aria-hidden className="size-6" />
        </Button>
      </div>
    </form>
  );
}
